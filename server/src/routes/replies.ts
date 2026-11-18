import { Hono } from 'hono'
import { z } from 'zod'
import { getDraft } from '../db/drafts.js'
import { getInboxMessage, insertInboxMessage, latestInboxForDraft, listInbox, type InboxMessage, type ReplyClass } from '../db/inbox.js'
import { applyReply } from '../replies/applyReply.js'
import { emailIn, saveReplyContact } from '../replies/replyContact.js'
import { checkInbox, inboxCheckState, type InboxCheckState } from '../replies/inboxJob.js'

export interface RepliesResponse {
  check: InboxCheckState
  messages: InboxMessage[]
}

const CLASSES = ['INTERESADO', 'PREGUNTA', 'MAS_ADELANTE', 'NO_INTERESADO', 'BAJA', 'AUTOMATICA', 'OTRO'] as const
const CLASS_LABEL: Record<ReplyClass, string> = {
  INTERESADO: 'Le interesa', PREGUNTA: 'Hizo una pregunta', MAS_ADELANTE: 'Más adelante', NO_INTERESADO: 'No le interesa',
  BAJA: 'Pidió no recibir más mensajes', AUTOMATICA: 'Respuesta automática', OTRO: 'Otra cosa',
}
const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa una fecha AAAA-MM-DD').nullable().optional()

export const manualReplySchema = z.object({
  classification: z.enum(CLASSES),
  note: z.string().trim().max(2_000, 'Máximo 2000 caracteres').optional(),
  date: dateField,
  /** Pidió la propuesta por correo, a esta dirección. */
  replyTo: z.string().trim().email('Escribe un correo válido').max(200).nullable().optional(),
})
const manualSchema = manualReplySchema.extend({ draftId: z.number().int().positive() })
const classifySchema = z.object({ classification: z.enum(CLASSES), date: dateField })

const DUPLICATE_WINDOW_MS = 10 * 60_000

/** Guarda lo que respondió un negocio a un mensaje enviado y lo aplica (CRM, secuencia, respuesta). */
export async function saveManualReply(draftId: number, reply: z.infer<typeof manualReplySchema>): Promise<Response> {
  const draft = getDraft(draftId)
  if (!draft || draft.status !== 'ENVIADO') return Response.json({ message: 'Solo se registran respuestas de mensajes enviados.' }, { status: 409 })
  // Un doble clic (o tres) no debe registrar la misma respuesta varias veces.
  const previous = latestInboxForDraft(draftId)
  if (previous && previous.classification === reply.classification && (previous.body ?? '') === (reply.note ?? '') && Date.now() - Date.parse(previous.receivedAt) < DUPLICATE_WINDOW_MS) {
    return Response.json(previous)
  }
  const wantsProposal = reply.classification === 'INTERESADO' || reply.classification === 'PREGUNTA'
  const replyTo = reply.replyTo || (draft.channel !== 'EMAIL' ? emailIn(reply.note) : null)
  if (wantsProposal && replyTo && draft.channel !== 'EMAIL') saveReplyContact(draft.leadId, replyTo)
  const summary = reply.note || CLASS_LABEL[reply.classification]
  const message = insertInboxMessage({
    messageId: null, inReplyTo: null, fromAddress: draft.recipient, fromName: null, subject: null,
    receivedAt: new Date().toISOString(), body: reply.note ?? null, kind: 'RESPUESTA', channel: draft.channel,
    draftId: draft.id, leadId: draft.leadId, business: draft.business, status: 'NUEVA',
  })
  if (!message) return Response.json({ message: 'No se pudo guardar la respuesta.' }, { status: 500 })
  await applyReply(message, reply.classification, summary, reply.date ?? null)
  return Response.json(getInboxMessage(message.id))
}

export const repliesRoutes = new Hono()
  .get('/', (c) => {
    const body: RepliesResponse = { check: inboxCheckState(), messages: listInbox() }
    return c.json(body)
  })
  .post('/check', async (c) => {
    const saved = await checkInbox()
    return c.json({ saved, check: inboxCheckState() })
  })
  // Respuestas del canal asistido (WhatsApp, Instagram) o de un correo leído fuera de PrisBots: las marcas tú.
  .post('/manual', async (c) => {
    const parsed = manualSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ message: 'Hay datos inválidos' }, 400)
    const { draftId, ...reply } = parsed.data
    return saveManualReply(draftId, reply)
  })
  // Corregir o completar la clasificación (las que quedaron en «Revisar»).
  .post('/:id/classify', async (c) => {
    const parsed = classifySchema.safeParse(await c.req.json().catch(() => null))
    const message = getInboxMessage(Number(c.req.param('id')))
    if (!parsed.success || !message) return c.json({ message: 'Petición inválida' }, 400)
    if (message.status === 'PROCESADA') return c.json({ message: 'Esa respuesta ya se procesó.' }, 409)
    const summary = message.summary ?? (message.body?.slice(0, 200) || CLASS_LABEL[parsed.data.classification])
    await applyReply(message, parsed.data.classification, summary, parsed.data.date ?? null)
    return c.json(getInboxMessage(message.id))
  })
