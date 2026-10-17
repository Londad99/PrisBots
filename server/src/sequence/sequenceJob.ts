import { crm } from '../crm/crmClient.js'
import { sentThread } from '../db/drafts.js'
import { listLeadStates, logLeadEvent, saveLeadState } from '../db/leadState.js'
import { nextSequenceStep } from './rules.js'

/**
 * Agente 15 (código): cada 30 minutos mira a quién le toca un toque de seguimiento.
 * No escribe nada: marca el negocio como SEGUIMIENTO_PENDIENTE y la redacción de
 * «Para enviar» lo incluye. Al terminar la secuencia sin respuesta, lo deja anotado.
 */

const TICK_MS = 30 * 60_000
let timer: NodeJS.Timeout | null = null

export interface SequenceRunResult {
  dueTouches: number
  finished: number
}

export async function runSequenceCheck(now = new Date()): Promise<SequenceRunResult> {
  const result: SequenceRunResult = { dueTouches: 0, finished: 0 }
  // Solo los contactados que no han respondido: cualquier respuesta cambia la etapa y detiene la secuencia.
  for (const state of listLeadStates().filter((item) => item.stage === 'CONTACTADO')) {
    const thread = sentThread(state.leadId).flatMap((draft) => (draft.sentAt ? [{ touch: draft.touch, sentAt: draft.sentAt }] : []))
    const decision = nextSequenceStep(thread, now)
    if (decision.kind === 'TOUCH') {
      saveLeadState({ ...state, stage: 'SEGUIMIENTO_PENDIENTE', updatedAt: now.toISOString() })
      logLeadEvent(state.leadId, 'secuencia', 'SEGUIMIENTO_PENDIENTE', { touch: decision.touch })
      result.dueTouches++
    } else if (decision.kind === 'FINISH') {
      saveLeadState({ ...state, stage: 'SIN_RESPUESTA', updatedAt: now.toISOString() })
      logLeadEvent(state.leadId, 'secuencia', 'SIN_RESPUESTA', { messages: thread.length })
      result.finished++
      // Solo una nota: descartarlo o volver a intentarlo más adelante lo decides tú en el CRM.
      await crm
        .post(`/api/leads/${state.leadId}/interactions`, {
          type: 'OTRO',
          subject: 'Sin respuesta (PrisBots)',
          description: `No respondió a ${thread.length} mensajes. PrisBots no le volverá a escribir.`,
        })
        .catch(() => undefined)
    }
  }
  return result
}

export function startSequenceChecks(): void {
  if (timer) return
  void runSequenceCheck()
  timer = setInterval(() => void runSequenceCheck(), TICK_MS)
}
