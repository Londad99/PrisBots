import { DRAFT_TEXT_VERSION, listDrafts, sentThread, updateDraft, type DraftRecord } from '../db/drafts.js'
import { getLeadState, logLeadEvent, saveLeadState, type LeadStage } from '../db/leadState.js'

/**
 * Mensajes de «Para enviar» redactados con una versión anterior de la guía.
 * No toca los enviados ni las respuestas: esos ya son parte de una conversación.
 */
export function staleDrafts(): DraftRecord[] {
  return listDrafts(['APROBADO', 'PROGRAMADO']).filter(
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
    updateDraft({ ...draft, status: 'DESCARTADO', error: null, sendAfter: null })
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
