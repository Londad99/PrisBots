import { composeJob, pendingToCompose, startComposition } from '../composition/composeJob.js'
import { latestReplyDraftFor, type DraftRecord } from '../db/drafts.js'
import type { ReplyClass } from '../db/inbox.js'
import { getLeadState } from '../db/leadState.js'
import { replyContactFor } from './replyContact.js'
import { presendProblems, type GateContext } from '../sending/presendGate.js'
import { budgetPausedUntil, COST } from '../llm/dailyBudget.js'

/**
 * Cuando un negocio pide la propuesta, la operadora no tiene que esperar la vuelta del piloto ni
 * saber dónde se arma: al registrar su respuesta empieza la redacción de ese negocio y su panel
 * muestra en qué va (preparando → lista en «Para enviar» → enviada).
 */

export type ProposalStep = 'PREPARANDO' | 'LISTA' | 'ENVIADA' | 'REVISAR'

export interface ProposalProgress {
  step: ProposalStep
  /** Una línea para la operadora: por qué tarda o qué pasó. */
  detail: string | null
  /** Pidió la propuesta por correo: la manda Prismond a esta dirección, no la operadora. */
  byEmail: string | null
}

/** Las respuestas que llevan boceto y propuesta (applyReply las pasa a POR_RESPONDER). */
const WANTS_PROPOSAL: ReadonlySet<ReplyClass> = new Set(['INTERESADO', 'PREGUNTA'])

const bogotaTime = (epoch: number) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' }).format(new Date(epoch))

/** Arranca ya la redacción de quien respondió con interés, si no hay otra en marcha. */
export function prepareProposalsNow(): boolean {
  if (composeJob.snapshot().running) return false
  const waiting = pendingToCompose().filter((state) => state.stage === 'POR_RESPONDER').map((state) => state.leadId)
  return waiting.length > 0 && startComposition({ leadIds: waiting })
}

function fromDraft(draft: DraftRecord): Omit<ProposalProgress, 'byEmail'> {
  switch (draft.status) {
    case 'APROBADO':
    case 'PROGRAMADO':
      return { step: 'LISTA', detail: draft.channel === 'EMAIL' ? `Va por correo a ${draft.recipient}: la manda Prismond. Tú no tienes que enviar nada.` : null }
    case 'ENVIADO':
      return { step: 'ENVIADA', detail: draft.channel === 'EMAIL' ? `Se la mandamos por correo a ${draft.recipient}.` : null }
    case 'EN_CURSO':
      return { step: 'PREPARANDO', detail: null }
    default:
      return { step: 'REVISAR', detail: 'PrisBots no la pudo dejar lista sola. Avisa para que la revisen en PrisBots.' }
  }
}

/**
 * En qué va la propuesta de un chat enviado, según su última respuesta anotada; null si esa
 * respuesta no lleva propuesta (o todavía no hay respuesta).
 */
export function proposalProgress(
  sent: Pick<DraftRecord, 'leadId'>,
  reply: { classification: ReplyClass | null; receivedAt: string } | null,
  gate: GateContext | null = null,
  now = Date.now(),
): ProposalProgress | null {
  const progress = progressOf(sent, reply, gate, now)
  if (!progress) return null
  const draft = reply ? latestReplyDraftFor(sent.leadId, reply.receivedAt) : null
  const byEmail = draft?.channel === 'EMAIL' ? draft.recipient : (replyContactFor(sent.leadId)?.recipient ?? null)
  return { ...progress, byEmail }
}

function progressOf(
  sent: Pick<DraftRecord, 'leadId'>,
  reply: { classification: ReplyClass | null; receivedAt: string } | null,
  gate: GateContext | null,
  now: number,
): Omit<ProposalProgress, 'byEmail'> | null {
  if (!reply?.classification || !WANTS_PROPOSAL.has(reply.classification)) return null
  const draft = latestReplyDraftFor(sent.leadId, reply.receivedAt)
  const waiting = getLeadState(sent.leadId)?.stage === 'POR_RESPONDER'
  // Aplazada pero todavía en cola: la redacción lo vuelve a intentar.
  // Retenida por la revisión final: no le aparece en «Para enviar», así que no puede decir «lista».
  if (draft?.status === 'APROBADO' && gate && presendProblems(draft, gate).length > 0) {
    return { step: 'REVISAR', detail: 'PrisBots la frenó en la revisión final y no te aparece en «Para enviar». Avisa para que la revisen.' }
  }
  if (draft && !(waiting && (draft.status === 'APLAZADO' || draft.status === 'DESCARTADO'))) return fromDraft(draft)
  if (!waiting) return null
  const paused = budgetPausedUntil(COST.message, undefined, now)
  if (paused !== null) return { step: 'PREPARANDO', detail: `Se arma sola cuando vuelva el cupo de la IA, hacia las ${bogotaTime(paused)}.` }
  return { step: 'PREPARANDO', detail: composeJob.snapshot().running ? null : 'En cola: empieza en un momento.' }
}
