import { DRAFT_TEXT_VERSION, listDrafts, RETIRED_REASON, sentThread, updateDraft, type DraftRecord } from '../db/drafts.js'
import { getLeadState, logLeadEvent, saveLeadState, type LeadStage } from '../db/leadState.js'
import { cancelScheduled } from '../sending/emailScheduler.js'

/** Estados sin enviar que se rehacen: aprobados, programados y aplazados. */
const STALE_STATUSES: DraftRecord['status'][] = ['APROBADO', 'PROGRAMADO', 'APLAZADO']

/**
 * Mensajes de «Para enviar» redactados con una versión anterior de la guía.
 * No toca los enviados ni las respuestas: esos ya son parte de una conversación.
 */
export function staleDrafts(): DraftRecord[] {
  return listDrafts(STALE_STATUSES).filter(
    (draft) => draft.kind === 'CONTACTO' && draft.textVersion < DRAFT_TEXT_VERSION,
  )
}

/** A qué etapa vuelve el negocio para que el piloto lo redacte otra vez. */
function stageAfterRetire(draft: DraftRecord): LeadStage {
  return draft.touch > 0 || sentThread(draft.leadId).length > 0 ? 'SEGUIMIENTO_PENDIENTE' : 'SELECCIONADO'
}

/**
 * Retira los mensajes viejos para que el piloto los rehaga con la guía nueva.
 * Devuelve cuántos retiró. Solo actúa sobre borradores sin enviar de tipo CONTACTO.
 */
export function retireStaleDrafts(): number {
  const stale = staleDrafts()
  for (const draft of stale) {
    // Un correo programado se cancela primero: queda el registro del envío cancelado.
    if (draft.status === 'PROGRAMADO') cancelScheduled(draft.id)
    updateDraft({ ...draft, status: 'DESCARTADO', error: RETIRED_REASON, sendAfter: null })
    const state = getLeadState(draft.leadId)
    if (state) saveLeadState({ ...state, stage: stageAfterRetire(draft), updatedAt: new Date().toISOString() })
    logLeadEvent(draft.leadId, 'piloto', 'RETIRADO_POR_VERSION', {
      draftId: draft.id,
      textVersion: draft.textVersion,
      currentVersion: DRAFT_TEXT_VERSION,
    })
  }
  return stale.length
}
