import { crm } from '../crm/crmClient.js'
import { getDraft, updateDraft, type DraftRecord } from '../db/drafts.js'
import { getLeadState, logLeadEvent, saveLeadState } from '../db/leadState.js'

/**
 * Agente 13 (código): registra en el CRM un mensaje que ya enviaste.
 * Toma el negocio (el bot pasa a ser el responsable), lo pasa a CONTACTADO, guarda el
 * mensaje como interacción y crea el seguimiento del día 3.
 */

const FIRST_FOLLOW_UP_DAYS = 3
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

export async function markSent(draftId: number): Promise<DraftRecord> {
  const draft = getDraft(draftId)
  if (!draft) throw new SendError('El mensaje no existe.', 404)
  if (draft.status !== 'APROBADO') throw new SendError('Solo se puede marcar como enviado un mensaje aprobado.', 409)

  const label = CHANNEL_LABEL[draft.channel]
  try {
    await crm.post(`/api/review/${draft.leadId}/claim`)
    await crm.patch(`/api/leads/${draft.leadId}/status`, { status: 'CONTACTADO' })
    await crm.post(`/api/leads/${draft.leadId}/interactions`, {
      type: CRM_INTERACTION_TYPE[draft.channel],
      subject: draft.subject ?? `Primer mensaje por ${label} (PrisBots)`,
      description: [draft.body, draft.signature].filter(Boolean).join('\n\n').slice(0, 5000),
      nextAction: `Seguimiento en ${FIRST_FOLLOW_UP_DAYS} días si no responde`,
    })
    await crm.post('/api/follow-ups', {
      leadId: draft.leadId,
      title: `Seguimiento 1 por ${label}: ${draft.business}`.slice(0, 160),
      description: 'PrisBots: revisar si respondió al primer mensaje; si no, preparar el segundo toque.',
      dueDate: colombiaDatePlusDays(FIRST_FOLLOW_UP_DAYS),
      priority: 'MEDIA',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'error'
    throw new SendError(`No se pudo registrar en el CRM: ${message}. El mensaje sigue en «Para enviar».`, 502)
  }

  const sent: DraftRecord = { ...draft, status: 'ENVIADO', sentAt: new Date().toISOString() }
  updateDraft(sent)
  const state = getLeadState(draft.leadId)
  if (state) saveLeadState({ ...state, stage: 'CONTACTADO', updatedAt: new Date().toISOString() })
  logLeadEvent(draft.leadId, 'ejecutor', 'ENVIADO', { draftId, channel: draft.channel })
  return sent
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
