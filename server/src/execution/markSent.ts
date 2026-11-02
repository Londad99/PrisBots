import { crm } from '../crm/crmClient.js'
import { getDraft, listDrafts, sentThread, unsentDraftsFor, updateDraft, type DraftRecord } from '../db/drafts.js'
import { getLeadState, logLeadEvent, saveLeadState, type LeadStage } from '../db/leadState.js'

/**
 * Agente 13 (código): registra en el CRM un mensaje que ya enviaste.
 * Toma el negocio (el bot pasa a ser el responsable), lo pasa a CONTACTADO, guarda el
 * mensaje como interacción y crea el seguimiento del día 3.
 */

const FIRST_FOLLOW_UP_DAYS = 3
/** Tras enviar la propuesta, si no agenda la consulta, se le escribe a los 2 días. */
const PROPOSAL_FOLLOW_UP_DAYS = 2
const CRM_INTERACTION_TYPE: Record<DraftRecord['channel'], string> = { EMAIL: 'EMAIL', WHATSAPP: 'WHATSAPP', INSTAGRAM: 'INSTAGRAM' }
const CHANNEL_LABEL: Record<DraftRecord['channel'], string> = { EMAIL: 'correo', WHATSAPP: 'WhatsApp', INSTAGRAM: 'Instagram' }

export class SendError extends Error {
  readonly status: 404 | 409 | 502

  constructor(message: string, status: 404 | 409 | 502) {
    super(message)
    this.name = 'SendError'
    this.status = status
  }
}

/** Fecha de Colombia (YYYY-MM-DD) dentro de n días: los seguimientos del CRM son fechas sin hora. */
export function colombiaDatePlusDays(days: number, from = new Date()): string {
  const shifted = new Date(from.getTime() + days * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(shifted)
}

/** Prefijo del error de un mensaje enviado que aún no quedó registrado en el CRM. */
export const CRM_PENDING_PREFIX = 'Falta registrar en el CRM: '

/** «Ya lo envié» (WhatsApp, Instagram o un correo enviado a mano). */
export async function markSent(draftId: number): Promise<DraftRecord> {
  const draft = getDraft(draftId)
  if (!draft) throw new SendError('El mensaje no existe.', 404)
  if (draft.status !== 'APROBADO') throw new SendError('Solo se puede marcar como enviado un mensaje aprobado.', 409)
  return finishSent(draft, null)
}

/**
 * Deja el mensaje como enviado y lo registra en el CRM. Primero se marca enviado: si el CRM
 * falla, el mensaje NO vuelve a «Para enviar» (se reenviaría); queda pendiente de registro.
 */
export async function finishSent(draft: DraftRecord, messageId: string | null): Promise<DraftRecord> {
  const sent: DraftRecord = { ...draft, status: 'ENVIADO', sentAt: new Date().toISOString(), sendAfter: null, messageId, error: null }
  updateDraft(sent)
  const state = getLeadState(draft.leadId)
  // Tras la respuesta con propuesta la conversación es tuya: no se reanudan los toques.
  if (state) saveLeadState({ ...state, stage: draft.kind === 'RESPUESTA' ? 'RESPONDIO' : 'CONTACTADO', updatedAt: new Date().toISOString() })
  logLeadEvent(draft.leadId, 'ejecutor', 'ENVIADO', { draftId: draft.id, channel: draft.channel, messageId })
  return registerInCrm(sent)
}

/** Reintento del registro en el CRM de un mensaje ya enviado. */
export async function retryCrmRegistration(draftId: number): Promise<DraftRecord> {
  const draft = getDraft(draftId)
  if (!draft) throw new SendError('El mensaje no existe.', 404)
  if (draft.status !== 'ENVIADO' || !draft.error?.startsWith(CRM_PENDING_PREFIX)) {
    throw new SendError('Ese mensaje no tiene registro pendiente en el CRM.', 409)
  }
  return registerInCrm(draft)
}

async function registerInCrm(draft: DraftRecord): Promise<DraftRecord> {
  try {
    if (draft.kind === 'RESPUESTA') await registerProposalReply(draft)
    else if (draft.touch > 0) await registerTouch(draft)
    else await registerFirstMessage(draft)
  } catch (error) {
    const pending: DraftRecord = { ...draft, error: `${CRM_PENDING_PREFIX}${error instanceof Error ? error.message : 'error'}` }
    updateDraft(pending)
    return pending
  }
  const registered: DraftRecord = { ...draft, error: null }
  updateDraft(registered)
  return registered
}

const messageText = (draft: DraftRecord) => [draft.body, draft.signature].filter(Boolean).join('\n\n').slice(0, 5000)

/** Primer mensaje: el bot toma el negocio, lo pasa a CONTACTADO y deja el seguimiento del día 3. */
async function registerFirstMessage(draft: DraftRecord): Promise<void> {
  const label = CHANNEL_LABEL[draft.channel]
  await crm.post(`/api/review/${draft.leadId}/claim`)
  await crm.patch(`/api/leads/${draft.leadId}/status`, { status: 'CONTACTADO' })
  await crm.post(`/api/leads/${draft.leadId}/interactions`, {
    type: CRM_INTERACTION_TYPE[draft.channel],
    subject: draft.subject ?? `Primer mensaje por ${label} (PrisBots)`,
    description: messageText(draft),
    nextAction: `Seguimiento en ${FIRST_FOLLOW_UP_DAYS} días si no responde`,
  })
  await crm.post('/api/follow-ups', {
    leadId: draft.leadId,
    title: `Seguimiento 1 por ${label}: ${draft.business}`.slice(0, 160),
    description: 'PrisBots: revisar si respondió al primer mensaje; si no, preparar el segundo toque.',
    dueDate: colombiaDatePlusDays(FIRST_FOLLOW_UP_DAYS),
    priority: 'MEDIA',
  })
}

async function registerTouch(draft: DraftRecord): Promise<void> {
  await crm.post(`/api/leads/${draft.leadId}/interactions`, {
    type: CRM_INTERACTION_TYPE[draft.channel],
    subject: `Seguimiento ${draft.touch} por ${CHANNEL_LABEL[draft.channel]} (PrisBots)`,
    description: messageText(draft),
  })
}

/** Respuesta con propuesta: queda la interacción y un seguimiento para confirmar la consulta. */
async function registerProposalReply(draft: DraftRecord): Promise<void> {
  await crm.post(`/api/leads/${draft.leadId}/interactions`, {
    type: CRM_INTERACTION_TYPE[draft.channel],
    subject: `Respuesta con propuesta por ${CHANNEL_LABEL[draft.channel]} (PrisBots)`,
    description: messageText(draft),
    nextAction: 'Agendar la consulta inicial gratis',
  })
  await crm.post('/api/follow-ups', {
    leadId: draft.leadId,
    title: `Confirmar la consulta con ${draft.business}`.slice(0, 160),
    description: 'PrisBots: se le envió la propuesta. Si no ha agendado la consulta, escríbele o llámalo.',
    dueDate: colombiaDatePlusDays(PROPOSAL_FOLLOW_UP_DAYS),
    priority: 'ALTA',
  })
}

/** A qué etapa vuelve el negocio para que se redacte otra vez, sin tocar lo ya enviado. */
function stageAfterRedraft(draft: DraftRecord): LeadStage {
  if (draft.kind === 'RESPUESTA') return 'POR_RESPONDER'
  return draft.touch > 0 || sentThread(draft.leadId).length > 0 ? 'SEGUIMIENTO_PENDIENTE' : 'SELECCIONADO'
}

/**
 * Retira un mensaje no enviado y devuelve el negocio a la cola para redactarlo otra vez.
 * Es distinto de «No contactar»: aquí el negocio sigue vivo.
 */
export function redraftDraft(draftId: number): DraftRecord {
  const draft = getDraft(draftId)
  if (!draft) throw new SendError('El mensaje no existe.', 404)
  if (draft.status === 'ENVIADO') throw new SendError('Ese mensaje ya se envió.', 409)
  if (draft.status === 'EN_CURSO') throw new SendError('Ese mensaje se está redactando.', 409)
  const redrafted: DraftRecord = { ...draft, status: 'DESCARTADO', error: null, sendAfter: null }
  updateDraft(redrafted)
  const state = getLeadState(draft.leadId)
  if (state) saveLeadState({ ...state, stage: stageAfterRedraft(draft), updatedAt: new Date().toISOString() })
  logLeadEvent(draft.leadId, 'tú', 'REDACTAR_DE_NUEVO', { draftId })
  return redrafted
}

/** No contactar este negocio (lo decides tú en la bandeja). Solo cambia PrisBots, no el CRM. */
export function discardDraft(draftId: number): DraftRecord {
  const draft = getDraft(draftId)
  if (!draft) throw new SendError('El mensaje no existe.', 404)
  if (draft.status === 'ENVIADO') throw new SendError('Ese mensaje ya se envió.', 409)
  const discarded: DraftRecord = { ...draft, status: 'DESCARTADO' }
  updateDraft(discarded)
  const state = getLeadState(draft.leadId)
  if (state) saveLeadState({ ...state, stage: 'DESCARTADO', updatedAt: new Date().toISOString() })
  logLeadEvent(draft.leadId, 'tú', 'DESCARTADO', { draftId })
  return discarded
}

/** Mientras dura la secuencia de toques: después de esto ya respondió o terminó. */
const IN_SEQUENCE: LeadStage[] = ['CONTACTADO', 'SEGUIMIENTO_PENDIENTE', 'LISTO_PARA_ENVIAR', 'APLAZADO']

export function canMarkNotSeen(draft: Pick<DraftRecord, 'channel' | 'status'>, stage: LeadStage | null): boolean {
  return draft.channel === 'INSTAGRAM' && draft.status === 'ENVIADO' && stage !== null && IN_SEQUENCE.includes(stage)
}

/**
 * «No lo ha visto»: el mensaje de Instagram sigue como solicitud sin abrir. No se le mandan los
 * toques (decisión del 2026-11-01): se descartan los pendientes y termina la secuencia.
 */
export async function markNotSeen(draftId: number): Promise<DraftRecord> {
  const draft = getDraft(draftId)
  if (!draft) throw new SendError('El mensaje no existe.', 404)
  const state = getLeadState(draft.leadId)
  if (!state || !canMarkNotSeen(draft, state.stage)) {
    throw new SendError('Solo se marca un mensaje de Instagram enviado a un negocio que todavía no ha respondido.', 409)
  }
  for (const pending of unsentDraftsFor(draft.leadId)) updateDraft({ ...pending, status: 'DESCARTADO', error: 'No vio el primer mensaje' })
  saveLeadState({ ...state, stage: 'SIN_RESPUESTA', updatedAt: new Date().toISOString() })
  logLeadEvent(draft.leadId, 'tú', 'NO_LO_VIO', { draftId })
  await crm
    .post(`/api/leads/${draft.leadId}/interactions`, {
      type: 'OTRO',
      subject: 'No vio el mensaje (PrisBots)',
      description: 'El mensaje de Instagram sigue sin abrir: PrisBots no le enviará seguimientos.',
    })
    .catch(() => undefined)
  return draft
}

/** «Redactar de nuevo todos»: lo que está en «Para enviar» y lo aplazado vuelve a la cola del piloto. */
export function redraftAll(): number {
  const pending = listDrafts(['APROBADO', 'PROGRAMADO', 'APLAZADO'])
  for (const draft of pending) redraftDraft(draft.id)
  return pending.length
}

/**
 * «Marcar tanda como enviada»: solo los que dejaste marcados (desmarcas los que el operador no
 * envió). Uno que falle no detiene a los demás.
 */
export async function markSentBatch(draftIds: number[]): Promise<{ sent: number; failed: string[] }> {
  let sent = 0
  const failed: string[] = []
  for (const id of draftIds) {
    try {
      await markSent(id)
      sent++
    } catch (error) {
      failed.push(`${getDraft(id)?.business ?? `#${id}`}: ${error instanceof Error ? error.message : 'error'}`)
    }
  }
  return { sent, failed }
}
