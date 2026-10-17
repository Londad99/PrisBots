import { dueEmails, emailsUsedBetween, getDraft, lastEmailSendAt, sentThread, updateDraft, type DraftRecord } from '../db/drafts.js'
import { logLeadEvent } from '../db/leadState.js'
import { finishSent, SendError } from '../execution/markSent.js'
import { buildEmail } from '../mail/emailContent.js'
import { sendEmail, SmtpError } from '../mail/smtp.js'
import { emailQuotaForWeek } from '../prioritization/rules.js'
import { getSettings, updateSettings } from '../settings/settingsStore.js'
import { colombiaDayBounds, colombiaTime, isBusinessTime, nextBusinessTime, nextSendSlot, warmupWeekIndex } from './rules.js'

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

  const slot = nextSendSlot({
    now: new Date(),
    lastSendAt: lastEmailSendAt(),
    usedByDay: (date) => {
      const { start, end } = colombiaDayBounds(date)
      return emailsUsedBetween(start, end)
    },
    quotaForDay: (date) => emailQuotaForWeek(settings.emailWarmupSchedule, warmupWeekIndex(settings.warmupStartDate, date)),
    random: Math.random,
  })
  if (!slot) throw new SendError('No hay cupo de correos en las próximas 3 semanas. Revisa el calendario de calentamiento en Ajustes.', 409)

  const scheduled: DraftRecord = { ...draft, status: 'PROGRAMADO', sendAfter: slot.toISOString(), error: null }
  updateDraft(scheduled)
  logLeadEvent(draft.leadId, 'ejecutor', 'PROGRAMADO', { draftId, sendAfter: scheduled.sendAfter })
  return scheduled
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
  const [due] = dueEmails(now.toISOString())
  if (!due) return

  // Si el servidor estuvo apagado y se pasó la hora, no se envía fuera de horario: se mueve.
  if (!isBusinessTime(now)) {
    updateDraft({ ...due, sendAfter: nextBusinessTime(now).toISOString() })
    return
  }
  try {
    const { text, html } = buildEmail(due.body ?? '', due.signature)
    const threadIds = due.touch > 0 ? sentThread(due.leadId).flatMap((draft) => (draft.messageId ? [draft.messageId] : [])) : []
    const messageId = await sendEmail({
      to: due.recipient,
      subject: due.subject ?? 'Prismond',
      text,
      html,
      ...(threadIds.length > 0 ? { inReplyTo: threadIds[threadIds.length - 1], references: threadIds } : {}),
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
