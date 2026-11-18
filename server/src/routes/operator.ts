import { Hono } from 'hono'
import { z } from 'zod'
import { askAssistant, AssistantError, assistantBase, assistantStatus, setupCommand } from '../assistant/assistant.js'
import { env } from '../config/env.js'
import { loadQuickReplies } from '../content/content.js'
import { clientAddress } from '../localOnly.js'
import { listDrafts, type DraftRecord } from '../db/drafts.js'
import { latestReplyByDraft, type ReplyClass } from '../db/inbox.js'
import { discardDraft, markSent, SendError } from '../execution/markSent.js'
import { addExclusion } from '../db/inbox.js'
import { logLeadEvent } from '../db/leadState.js'
import { gateContext, type GateContext } from '../sending/presendGate.js'
import { getSettings } from '../settings/settingsStore.js'
import { prepareProposalsNow, proposalProgress, type ProposalProgress } from '../replies/proposalProgress.js'
import { chatsForOperator } from './outbox.js'
import { manualReplySchema, saveManualReply } from './replies.js'

/** Lo que ve la operadora por Tailscale: los chats listos, los que ya envió con su respuesta y la guía para contestar. */

const assistantSchema = z.object({
  sessionId: z.string().regex(/^ses[\w-]+$/).nullable(),
  text: z.string().trim().min(1).max(4_000),
  draftId: z.number().int().positive().nullable(),
})

/** Por qué la operadora no le manda un mensaje a un negocio. */
export const DISCARD_REASONS = {
  NO_ES_EL_NEGOCIO: 'El contacto no es de ese negocio',
  CERRADO: 'Está cerrado o ya no existe',
  NO_APLICA: 'No encaja (ya tiene página, es una cadena, otro país…)',
  OTRO: 'Otro motivo',
} as const

const discardSchema = z.object({
  reason: z.enum(Object.keys(DISCARD_REASONS) as [keyof typeof DISCARD_REASONS, ...Array<keyof typeof DISCARD_REASONS>]),
  note: z.string().trim().max(500).optional(),
})

/** Chats enviados que todavía puede anotar: los del último mes. */
const SENT_WINDOW_DAYS = 30
const SENT_LIMIT = 80

export interface OperatorSentChat {
  draftId: number
  business: string
  channel: DraftRecord['channel']
  recipient: string
  sentAt: string | null
  /** La última respuesta anotada, o null si no respondió o todavía no se anotó. */
  reply: { classification: ReplyClass | null; receivedAt: string } | null
  /** Si pidió la propuesta: en qué va (preparando, lista en «Para enviar», enviada). */
  proposal: ProposalProgress | null
}

export function sentChatsForOperator(now = new Date(), gate: GateContext | null = null): OperatorSentChat[] {
  const since = new Date(now.getTime() - SENT_WINDOW_DAYS * 86_400_000).toISOString()
  const replies = latestReplyByDraft()
  return listDrafts(['ENVIADO'])
    .filter((draft) => draft.channel !== 'EMAIL' && (draft.sentAt ?? '') >= since)
    .slice(0, SENT_LIMIT)
    .map((draft) => {
      const reply = replies.get(draft.id) ?? null
      return {
        draftId: draft.id,
        business: draft.business,
        channel: draft.channel,
        recipient: draft.recipient,
        sentAt: draft.sentAt,
        reply,
        proposal: proposalProgress(draft, reply, gate),
      }
    })
}

export const operatorRoutes = new Hono()
  .get('/drafts', async (c) => c.json(await chatsForOperator()))
  .post('/drafts/:id/sent', async (c) => {
    const id = Number(c.req.param('id'))
    // Solo los suyos: un correo o algo retenido no se marca desde aquí.
    if (!(await chatsForOperator()).some((draft) => draft.id === id)) return c.json({ message: 'Ese mensaje ya no está en tu lista.' }, 404)
    try {
      return c.json(await markSent(id))
    } catch (error) {
      if (error instanceof SendError) return c.json({ message: error.message }, error.status)
      throw error
    }
  })
  // «No enviar»: no le escribe a ese negocio. Si el contacto es de otro, tampoco se usa para nadie más.
  .post('/drafts/:id/discard', async (c) => {
    const id = Number(c.req.param('id'))
    const draft = (await chatsForOperator()).find((item) => item.id === id)
    if (!draft) return c.json({ message: 'Ese mensaje ya no está en tu lista.' }, 404)
    const parsed = discardSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ message: 'Elige el motivo.' }, 400)
    const { reason, note } = parsed.data
    try {
      const discarded = discardDraft(id)
      logLeadEvent(draft.leadId, 'operadora', 'NO_ENVIAR', { draftId: id, reason: DISCARD_REASONS[reason], note: note ?? null })
      if (reason === 'NO_ES_EL_NEGOCIO') addExclusion(draft.recipient, draft.leadId, `La operadora: no es de ${draft.business}`)
      return c.json(discarded)
    } catch (error) {
      if (error instanceof SendError) return c.json({ message: error.message }, error.status)
      throw error
    }
  })
  .get('/sent', async (c) => {
    // Si el piloto no ha pasado, la propuesta de quien la pidió empieza ya (no espera la hora).
    prepareProposalsNow()
    return c.json(sentChatsForOperator(new Date(), await gateContext((await getSettings()).smtpUser)))
  })
  .post('/drafts/:id/reply', async (c) => {
    const id = Number(c.req.param('id'))
    // Solo sus chats enviados: los correos se anotan desde «Respuestas».
    if (!sentChatsForOperator().some((chat) => chat.draftId === id)) return c.json({ message: 'Ese mensaje no está en tus chats enviados.' }, 404)
    const parsed = manualReplySchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ message: 'Hay datos inválidos' }, 400)
    const response = await saveManualReply(id, parsed.data)
    if (response.ok) prepareProposalsNow()
    return response
  })
  .get('/quick-replies', async (c) => c.json(await loadQuickReplies()))
  // Asistente: el OpenCode de quien pide, en su propia IP.
  .get('/assistant', async (c) => {
    const host = clientAddress(c).replace(/^::ffff:/, '')
    const status = await assistantStatus(assistantBase(host))
    return c.json({ ...status, command: setupCommand(host, env.PRISBOTS_ASSISTANT_PORT) })
  })
  .post('/assistant/messages', async (c) => {
    const parsed = assistantSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ message: 'Escribe algo para el asistente (máximo 4000 caracteres).' }, 400)
    const { draftId, ...rest } = parsed.data
    // El contexto de un chat solo si es uno de los suyos.
    const ownChat = draftId !== null && sentChatsForOperator().some((chat) => chat.draftId === draftId) ? draftId : null
    try {
      return c.json(await askAssistant(assistantBase(clientAddress(c)), { ...rest, draftId: ownChat }))
    } catch (error) {
      if (error instanceof AssistantError) return c.json({ message: error.message }, 502)
      throw error
    }
  })
