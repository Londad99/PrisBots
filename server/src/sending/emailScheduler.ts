import { dueEmails, emailsUsedBetween, getDraft, lastEmailSendAt, lastEmailSentAt, recipientTakenBy, sentThread, updateDraft, type DraftRecord } from '../db/drafts.js'
import { getInboxMessage } from '../db/inbox.js'
import { logLeadEvent } from '../db/leadState.js'
import { finishSent, SendError } from '../execution/markSent.js'
import { buildEmail } from '../mail/emailContent.js'
import { sendEmail, SmtpError, type OutgoingEmail } from '../mail/smtp.js'
import { proposalPdfForDraft } from '../proposal/forDraft.js'
import { emailQuotaForWeek } from '../prioritization/rules.js'
import { getSettings, updateSettings, type Settings } from '../settings/settingsStore.js'
import { coldEmailPause } from './bounceGuard.js'
import { gateContext, heldMessage, presendProblems } from './presendGate.js'
import { colombiaDayBounds, colombiaTime, isBusinessTime, MAX_GAP_MINUTES, MIN_GAP_MINUTES, nextBusinessTime, nextSendSlot, warmupWeekIndex } from './rules.js'

/**
 * Agente 13 para el correo: tú das clic en «Enviar» y el correo se PROGRAMA para el próximo
 * hueco válido (horario hábil, separación al azar y cupo del día). Cada 30 s se envía lo que toca.
 * En modo simulación no sale nada: lo programado espera.
 */

const TICK_MS = 30_000
let timer: NodeJS.Timeout | null = null
let ticking = false

export async function scheduleEmail(draftId: number): Promise<DraftRecord> {
  const draft = getDraft(draftId)
  if (!draft) throw new SendError('El mensaje no existe.', 404)
  if (draft.channel !== 'EMAIL') throw new SendError('Solo los correos se envían automáticamente.', 409)
  if (draft.status !== 'APROBADO') throw new SendError('Solo se puede enviar un mensaje aprobado.', 409)

  const settings = await getSettings()
  if (settings.dryRun) throw new SendError('El modo simulación está activado: desactívalo en Ajustes para enviar correos reales.', 409)
  if (!settings.smtpUser || !settings.smtpPassword) throw new SendError('Falta configurar el correo de Prismond en Ajustes.', 409)
  if (draft.kind === 'CONTACTO') {
    const twin = recipientTakenBy(draft.recipient, draft.leadId, ['PROGRAMADO', 'ENVIADO'])
    if (twin) throw new SendError(`Ya hay un correo para ${draft.recipient} (${twin.business}): es el mismo negocio dos veces en el CRM.`, 409)
  }

  const held = presendProblems(draft, await gateContext(settings.smtpUser))
  if (held.length > 0) throw new SendError(heldMessage(held), 409)

  const slot = sendSlot(draft, settings)
  if (!slot) throw new SendError('No hay cupo de correos en las próximas 3 semanas. Revisa el calendario de calentamiento en Ajustes.', 409)

  const scheduled: DraftRecord = { ...draft, status: 'PROGRAMADO', sendAfter: slot.toISOString(), error: null }
  updateDraft(scheduled)
  logLeadEvent(draft.leadId, 'ejecutor', 'PROGRAMADO', { draftId, sendAfter: scheduled.sendAfter })
  return scheduled
}

/** El próximo hueco válido para ese correo: horario hábil, separación al azar y cupo del día. */
function sendSlot(draft: DraftRecord, settings: Settings): Date | null {
  return nextSendSlot({
    now: new Date(),
    lastSendAt: lastEmailSendAt(),
    usedByDay: (date) => {
      const { start, end } = colombiaDayBounds(date)
      return emailsUsedBetween(start, end)
    },
    // Las respuestas a quien mostró interés no esperan cupo: son conversaciones, no prospección.
    quotaForDay: (date) =>
      draft.kind === 'RESPUESTA' ? Number.MAX_SAFE_INTEGER : emailQuotaForWeek(settings.emailWarmupSchedule, warmupWeekIndex(settings.warmupStartDate, date)),
    random: Math.random,
  })
}

export function cancelScheduled(draftId: number): DraftRecord {
  const draft = getDraft(draftId)
  if (!draft) throw new SendError('El mensaje no existe.', 404)
  if (draft.status !== 'PROGRAMADO') throw new SendError('Ese correo no está programado.', 409)
  const back: DraftRecord = { ...draft, status: 'APROBADO', sendAfter: null }
  updateDraft(back)
  logLeadEvent(draft.leadId, 'tú', 'ENVIO_CANCELADO', { draftId })
  return back
}

/** Envía uno de los correos que ya tocan. Uno por vuelta: así se respeta la separación. */
export async function sendDueEmail(): Promise<void> {
  const settings = await getSettings()
  if (settings.dryRun) return
  const now = new Date()
  // Con el freno por rebotes puesto, solo salen las respuestas a quien nos escribió.
  const paused = coldEmailPause() !== null
  const due = dueEmails(now.toISOString()).find((draft) => !paused || draft.kind === 'RESPUESTA')
  if (!due) return

  // Si el servidor estuvo apagado y se pasó la hora, no se envía fuera de horario: se mueve.
  if (!isBusinessTime(now)) {
    updateDraft({ ...due, sendAfter: nextBusinessTime(now).toISOString() })
    return
  }
  const twin = due.kind === 'CONTACTO' ? recipientTakenBy(due.recipient, due.leadId, ['ENVIADO']) : null
  if (twin) {
    updateDraft({ ...due, status: 'DESCARTADO', sendAfter: null, error: `No se envió: ${due.recipient} ya recibió el correo de ${twin.business}.` })
    logLeadEvent(due.leadId, 'ejecutor', 'DUPLICADO', { draftId: due.id, otherDraftId: twin.id })
    return
  }
  // Si quedó de un día anterior (el PC estuvo apagado), se vuelve a programar con el cupo de hoy.
  if (due.sendAfter && due.sendAfter < colombiaDayBounds(colombiaTime(now).date).start) {
    const slot = sendSlot(due, settings)
    if (slot) {
      updateDraft({ ...due, sendAfter: slot.toISOString() })
      return
    }
  }
  // Varios atrasados por un apagado no salen en ráfaga: cada uno espera su separación al azar.
  const lastSent = lastEmailSentAt()
  if (lastSent && now.getTime() - lastSent.getTime() < MIN_GAP_MINUTES * 60_000) {
    const gapMs = (MIN_GAP_MINUTES + Math.random() * (MAX_GAP_MINUTES - MIN_GAP_MINUTES)) * 60_000
    updateDraft({ ...due, sendAfter: new Date(lastSent.getTime() + gapMs).toISOString() })
    return
  }
  const held = presendProblems(due, await gateContext(settings.smtpUser))
  if (held.length > 0) {
    updateDraft({ ...due, status: 'APROBADO', sendAfter: null, error: heldMessage(held) })
    logLeadEvent(due.leadId, 'ejecutor', 'RETENIDO', { draftId: due.id, problems: held })
    return
  }
  try {
    const { text, html } = buildEmail(due.body ?? '', due.signature)
    const messageId = await sendEmail({
      to: due.recipient,
      subject: due.subject ?? 'Prismond',
      text,
      html,
      ...threading(due),
      ...(due.kind === 'RESPUESTA' ? { attachments: [await proposalPdfForDraft(due.id)] } : {}),
    })
    if (!settings.warmupStartDate) await updateSettings({ warmupStartDate: colombiaTime(now).date })
    await finishSent(due, messageId)
  } catch (error) {
    // Un fallo del servidor de correo no reintenta solo: vuelve a «Para enviar» con el motivo.
    const message = error instanceof SmtpError || error instanceof Error ? error.message : 'Error al enviar'
    updateDraft({ ...due, status: 'APROBADO', sendAfter: null, error: `No se pudo enviar: ${message}` })
    logLeadEvent(due.leadId, 'ejecutor', 'ERROR_ENVIO', { draftId: due.id, message })
  }
}

/** Toques y respuestas van en el mismo hilo; la respuesta contesta a SU último correo. */
function threading(draft: DraftRecord): Pick<OutgoingEmail, 'inReplyTo' | 'references'> {
  if (draft.touch === 0 && draft.kind === 'CONTACTO') return {}
  const ids = sentThread(draft.leadId).flatMap((sent) => (sent.messageId ? [sent.messageId] : []))
  const theirs = draft.inboxId ? getInboxMessage(draft.inboxId)?.messageId : null
  if (theirs) ids.push(theirs)
  const last = ids[ids.length - 1]
  return last ? { inReplyTo: last, references: ids } : {}
}

export function startEmailScheduler(): void {
  if (timer) return
  timer = setInterval(() => {
    if (ticking) return
    ticking = true
    void sendDueEmail().finally(() => {
      ticking = false
    })
  }, TICK_MS)
}
