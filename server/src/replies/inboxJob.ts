import { crm } from '../crm/crmClient.js'
import { listDrafts } from '../db/drafts.js'
import { addExclusion, insertInboxMessage, listInboxByStatus, updateInboxMessage } from '../db/inbox.js'
import { getLeadState, logLeadEvent, saveLeadState } from '../db/leadState.js'
import { colombiaDatePlusDays } from '../execution/markSent.js'
import { checkBounceRate } from '../sending/bounceGuard.js'
import { getSettings } from '../settings/settingsStore.js'
import { applyReply } from './applyReply.js'
import { classifyReply } from './classifier.js'
import { fetchNewEmails, type FetchedEmail } from './imapReader.js'
import { bouncedRecipient, isAutoReply, isBounce, matchSentEmail, stripQuoted, type SentEmailRef } from './inboundParsing.js'

/**
 * Revisa el buzón cada 5 minutos (y cuando pulsas «Revisar ahora»): guarda lo nuevo,
 * procesa rebotes y clasifica las respuestas con el modelo local.
 */

const POLL_MS = 5 * 60_000

export interface InboxCheckState {
  running: boolean
  lastCheckAt: string | null
  lastNew: number
  error: string | null
}

const state: InboxCheckState = { running: false, lastCheckAt: null, lastNew: 0, error: null }
let timer: NodeJS.Timeout | null = null

export function inboxCheckState(): InboxCheckState {
  return { ...state }
}

function sentEmailRefs(): SentEmailRef[] {
  return listDrafts(['ENVIADO'])
    .filter((draft) => draft.channel === 'EMAIL')
    .map((draft) => ({ draftId: draft.id, leadId: draft.leadId, business: draft.business, recipient: draft.recipient, messageId: draft.messageId }))
}

/** Revisa el buzón una vez. Devuelve cuántos mensajes nuevos guardó. */
export async function checkInbox(): Promise<number> {
  if (state.running) return 0
  const settings = await getSettings()
  if (!settings.smtpUser || !settings.smtpPassword) return 0
  const refs = sentEmailRefs()
  // Sin correos enviados no hay a quién esperar respuesta.
  if (refs.length === 0) return 0

  state.running = true
  try {
    const firstSent = listDrafts(['ENVIADO'])
      .filter((draft) => draft.channel === 'EMAIL' && draft.sentAt)
      .map((draft) => draft.sentAt as string)
      .sort()[0]
    const emails = await fetchNewEmails(new Date(firstSent ?? Date.now()))
    let saved = 0
    for (const email of emails) {
      if (email.fromAddress === settings.smtpUser.toLowerCase()) continue
      if (await storeEmail(email, refs)) saved++
    }
    await classifyPending()
    Object.assign(state, { lastCheckAt: new Date().toISOString(), lastNew: saved, error: null })
    return saved
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Error al revisar el buzón'
    return 0
  } finally {
    state.running = false
  }
}

async function storeEmail(email: FetchedEmail, refs: SentEmailRef[]): Promise<boolean> {
  const base = {
    messageId: email.messageId, inReplyTo: email.inReplyTo, fromAddress: email.fromAddress, fromName: email.fromName,
    subject: email.subject, receivedAt: email.receivedAt, channel: 'EMAIL' as const,
  }
  if (isBounce(email)) {
    const recipient = bouncedRecipient(email, refs)
    const ref = refs.find((item) => item.recipient.toLowerCase() === recipient)
    const stored = insertInboxMessage({
      ...base, body: email.text.slice(0, 2_000), kind: 'REBOTE', draftId: ref?.draftId ?? null, leadId: ref?.leadId ?? null,
      business: ref?.business ?? null, status: 'NUEVA',
    })
    if (stored) await processBounce(stored.id, ref ?? null)
    return stored !== null
  }
  const ref = matchSentEmail(email, refs)
  const auto = isAutoReply(email)
  const stored = insertInboxMessage({
    ...base,
    body: stripQuoted(email.text),
    kind: ref ? 'RESPUESTA' : 'SIN_RELACION',
    draftId: ref?.draftId ?? null,
    leadId: ref?.leadId ?? null,
    business: ref?.business ?? null,
    status: !ref || auto ? 'PROCESADA' : 'NUEVA',
  })
  if (stored && auto) updateInboxMessage(stored.id, { classification: 'AUTOMATICA', summary: 'Respuesta automática' })
  return stored !== null
}

/** Un rebote: ese correo no existe. No se vuelve a escribir ahí y se avisa en el CRM. */
async function processBounce(inboxId: number, ref: SentEmailRef | null): Promise<void> {
  if (!ref) {
    updateInboxMessage(inboxId, { status: 'REVISAR', summary: 'Rebote que no se pudo asociar a ningún envío.' })
    return
  }
  addExclusion(ref.recipient, ref.leadId, 'El correo rebotó')
  const leadState = getLeadState(ref.leadId)
  if (leadState) saveLeadState({ ...leadState, stage: 'REBOTADO', updatedAt: new Date().toISOString() })
  logLeadEvent(ref.leadId, 'clasificador', 'REBOTE', { inboxId, recipient: ref.recipient })
  if (checkBounceRate()) console.warn('Correos en frío pausados por rebotes: revisa «Para enviar».')
  try {
    await crm.post(`/api/leads/${ref.leadId}/interactions`, {
      type: 'OTRO',
      subject: 'El correo rebotó (PrisBots)',
      description: `El correo a ${ref.recipient} no se pudo entregar. Hay que conseguir otro contacto.`,
    })
    await crm.post('/api/follow-ups', {
      leadId: ref.leadId,
      title: `Conseguir otro correo o contacto de ${ref.business}`.slice(0, 160),
      description: `PrisBots: el correo ${ref.recipient} rebotó.`,
      dueDate: colombiaDatePlusDays(1),
      priority: 'MEDIA',
    })
    updateInboxMessage(inboxId, { status: 'PROCESADA', classification: 'OTRO', summary: `Rebotó: ${ref.recipient}` })
  } catch (error) {
    updateInboxMessage(inboxId, { status: 'ERROR', error: `No se pudo avisar en el CRM: ${error instanceof Error ? error.message : 'error'}` })
  }
}

/** Clasifica las respuestas nuevas; sin Ollama, quedan para que las clasifiques tú. */
export async function classifyPending(): Promise<void> {
  for (const message of listInboxByStatus('NUEVA')) {
    const result = await classifyReply(message.body ?? message.subject ?? '', colombiaDatePlusDays(0))
    if (!result) {
      updateInboxMessage(message.id, { status: 'REVISAR', error: 'El modelo local no está disponible: clasifícala tú.' })
      continue
    }
    await applyReply(message, result.classification, result.summary, result.suggestedDate)
  }
}

export function startInboxPolling(): void {
  if (timer) return
  timer = setInterval(() => void checkInbox(), POLL_MS)
}
