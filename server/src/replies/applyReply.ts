import { crm } from '../crm/crmClient.js'
import { getDraft, unsentDraftsFor, updateDraft } from '../db/drafts.js'
import { addExclusion, updateInboxMessage, type InboxMessage, type ReplyClass } from '../db/inbox.js'
import { getLeadState, logLeadEvent, saveLeadState, type LeadStage } from '../db/leadState.js'
import { colombiaDatePlusDays } from '../execution/markSent.js'

/**
 * Lo que pasa en PrisBots y en el CRM según lo que respondió el negocio (DISENO.md, sección 7, agente 14).
 * En todos los casos reales la secuencia de toques se detiene (la etapa deja de ser CONTACTADO).
 */

const CHANNEL_TYPE = { EMAIL: 'EMAIL', WHATSAPP: 'WHATSAPP', INSTAGRAM: 'INSTAGRAM' } as const
const CHANNEL_LABEL = { EMAIL: 'correo', WHATSAPP: 'WhatsApp', INSTAGRAM: 'Instagram' } as const
/** "Más adelante" sin fecha: se vuelve a escribir en un mes. */
const LATER_DEFAULT_DAYS = 30

interface Outcome {
  stage: LeadStage | null
  crmStatus: 'RESPONDIO' | null
  discardNote: string | null
  followUp: { title: string; dueDate: string; priority: 'ALTA' | 'MEDIA' } | null
  exclude: boolean
}

/** Pura: decide qué hacer con cada tipo de respuesta (se prueba sin CRM). */
export function outcomeFor(classification: ReplyClass, business: string, summary: string, suggestedDate: string | null, today: () => string = () => colombiaDatePlusDays(0)): Outcome {
  switch (classification) {
    case 'INTERESADO':
    case 'PREGUNTA':
      // PrisBots redacta la respuesta con la propuesta; el seguimiento del CRM queda por si hay que llamarlo.
      return {
        stage: 'POR_RESPONDER', crmStatus: 'RESPONDIO', discardNote: null, exclude: false,
        followUp: { title: `Responder a ${business}: ${summary}`, dueDate: today(), priority: 'ALTA' },
      }
    case 'MAS_ADELANTE':
      return {
        stage: 'MAS_ADELANTE', crmStatus: 'RESPONDIO', discardNote: null, exclude: false,
        followUp: { title: `Volver a escribir a ${business} (pidió más adelante)`, dueDate: suggestedDate ?? colombiaDatePlusDays(LATER_DEFAULT_DAYS), priority: 'MEDIA' },
      }
    case 'NO_INTERESADO':
      return { stage: 'NO_INTERESADO', crmStatus: null, discardNote: `Respondió que no le interesa: ${summary}`, followUp: null, exclude: false }
    case 'BAJA':
      return { stage: 'BAJA', crmStatus: null, discardNote: `Pidió no recibir más mensajes: ${summary}`, followUp: null, exclude: true }
    default:
      // Automática u otra: no cambia nada; la secuencia sigue.
      return { stage: null, crmStatus: null, discardNote: null, followUp: null, exclude: false }
  }
}

/** Aplica la respuesta ya clasificada: estado local, lista de exclusión y CRM. */
export async function applyReply(message: InboxMessage, classification: ReplyClass, summary: string, suggestedDate: string | null): Promise<void> {
  updateInboxMessage(message.id, { classification, summary, suggestedDate })
  if (!message.leadId || classification === 'AUTOMATICA') {
    updateInboxMessage(message.id, { status: 'PROCESADA', error: null })
    return
  }
  if (classification === 'OTRO') {
    updateInboxMessage(message.id, { status: 'REVISAR', error: null })
    return
  }
  const business = message.business ?? 'el negocio'
  const outcome = outcomeFor(classification, business, summary, suggestedDate)
  if (outcome.exclude) {
    addExclusion(message.fromAddress, message.leadId, 'Pidió no recibir más mensajes')
    const draft = message.draftId ? getDraft(message.draftId) : null
    if (draft) addExclusion(draft.recipient, message.leadId, 'Pidió no recibir más mensajes')
  }
  if (outcome.stage) {
    // Ya respondió: el toque que estaba listo o programado no se envía.
    for (const draft of unsentDraftsFor(message.leadId)) {
      updateDraft({ ...draft, status: 'DESCARTADO', sendAfter: null, error: 'Respondió antes de enviarlo.' })
    }
    const state = getLeadState(message.leadId)
    if (state) saveLeadState({ ...state, stage: outcome.stage, updatedAt: new Date().toISOString() })
  }
  logLeadEvent(message.leadId, 'clasificador', `RESPUESTA_${classification}`, { inboxId: message.id, summary })

  try {
    await crm.post(`/api/leads/${message.leadId}/interactions`, {
      type: CHANNEL_TYPE[message.channel],
      subject: `Respuesta por ${CHANNEL_LABEL[message.channel]}: ${summary}`.slice(0, 200),
      description: (message.body ?? summary).slice(0, 5000),
      result: classification.replace('_', ' ').toLowerCase(),
    })
    if (outcome.crmStatus) await crm.patch(`/api/leads/${message.leadId}/status`, { status: outcome.crmStatus })
    if (outcome.discardNote) await crm.post(`/api/leads/${message.leadId}/discard`, { reason: 'OTRO', note: outcome.discardNote.slice(0, 500) })
    if (outcome.followUp) {
      await crm.post('/api/follow-ups', {
        leadId: message.leadId,
        title: outcome.followUp.title.slice(0, 160),
        description: `PrisBots: ${summary}`,
        dueDate: outcome.followUp.dueDate,
        priority: outcome.followUp.priority,
      })
    }
    updateInboxMessage(message.id, { status: 'PROCESADA', error: null })
  } catch (error) {
    updateInboxMessage(message.id, { status: 'ERROR', error: `No se pudo actualizar el CRM: ${error instanceof Error ? error.message : 'error'}` })
  }
}
