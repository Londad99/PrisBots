import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDeliverability } from '../agents/deliverabilityQa.js'
import { open, useDatabase } from '../db/database.js'
import { createDraft, emailsUsedBetween, listDrafts, unsentDraftsFor, updateDraft } from '../db/drafts.js'
import { insertInboxMessage, latestInterestedReply, updateInboxMessage } from '../db/inbox.js'
import { getLeadState, saveLeadState, type LeadStage } from '../db/leadState.js'
import { pendingToCompose, recoverInterruptedComposition } from './composeJob.js'

const words = (count: number) => Array.from({ length: count }, (_, index) => `palabra${index}`).join(' ')
const replyContext = { businessName: 'La Espiga', contactName: null, reply: true }

function lead(leadId: number, stage: LeadStage): void {
  saveLeadState({
    leadId, businessName: `Negocio ${leadId}`, stage, channel: 'WHATSAPP', dossierHash: 'h', valueScore: 70, valueReason: null,
    likelyPackage: 'presencia-digital', responseScore: 70, responseReason: null, priorityScore: 70, scoredAt: null, updatedAt: 'x',
  })
}

function inbound(leadId: number, receivedAt: string, classification: 'INTERESADO' | 'PREGUNTA' | 'NO_INTERESADO') {
  const message = insertInboxMessage({
    messageId: `<${leadId}-${receivedAt}@negocio.com>`, inReplyTo: null, fromAddress: 'dueño@negocio.com', fromName: null, subject: 'Re: Hola',
    receivedAt, body: `Mensaje del ${receivedAt}`, kind: 'RESPUESTA', channel: 'EMAIL', draftId: null, leadId, business: 'La Espiga', status: 'NUEVA',
  })
  if (message) updateInboxMessage(message.id, { classification })
  return message
}

test('QA de la respuesta: sin salida amable, con la consulta y sin precios escritos', () => {
  const body = `Claro que sí, La Espiga. ${words(40)}. Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros: ¿qué día te queda bien?`
  assert.deepEqual(checkDeliverability({ subject: null, body }, 'WHATSAPP', replyContext), [])
  // En el chat ya hay conversación: volver a saludar o presentarse se corrige; en el correo se saluda.
  const greeting = `Hola, soy Ana, de Prismond. ${body}`
  assert.ok(checkDeliverability({ subject: null, body: greeting }, 'WHATSAPP', replyContext).some((p) => p.includes('no saludes ni te presentes')))
  assert.ok(!checkDeliverability({ subject: 'Re: Hola', body: `Hola, equipo de La Espiga. ${body}` }, 'EMAIL', replyContext).some((p) => p.includes('no saludes')))
  // Sin el contexto de respuesta, un toque por correo pediría la salida amable y no ofrecería la consulta.
  const asTouch = checkDeliverability({ subject: 'Re: Hola', body }, 'EMAIL', { businessName: 'La Espiga', contactName: null, touch: 1 })
  assert.ok(asTouch.some((p) => p.includes('salida amable')))
  assert.ok(asTouch.some((p) => p.includes('ofrezcas la consulta')))

  const withPrice = `${body} La inversión es de $300.000 al mes.`
  assert.ok(checkDeliverability({ subject: null, body: withPrice }, 'WHATSAPP', replyContext).some((p) => p.includes('la inversión va en la propuesta')))
  const noCta = `Hola, equipo de La Espiga. ${words(50)}.`
  assert.ok(checkDeliverability({ subject: null, body: noCta }, 'WHATSAPP', replyContext).some((p) => p.includes('llamada a la acción')))
  assert.ok(checkDeliverability({ subject: null, body: `Hola, equipo de La Espiga. ${words(170)}` }, 'EMAIL', replyContext).some((p) => p.startsWith('Muy largo')))
})

test('la respuesta puede saludar a quien escribió sin nombrar al negocio; el primer mensaje no', () => {
  const body = `Hola, Ángel, gracias por responder. ${words(40)}. Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros: ¿qué día te queda bien?`
  assert.ok(!checkDeliverability({ subject: null, body }, 'WHATSAPP', replyContext).some((p) => p.startsWith('Nombra al negocio')))
  assert.ok(checkDeliverability({ subject: null, body }, 'WHATSAPP', { businessName: 'La Espiga', contactName: null }).some((p) => p.startsWith('Nombra al negocio')))
})

test('se redacta primero a quien respondió, luego los toques y al final los nuevos', () => {
  useDatabase(open(':memory:'))
  lead(1, 'SELECCIONADO')
  lead(2, 'SEGUIMIENTO_PENDIENTE')
  lead(3, 'POR_RESPONDER')
  lead(4, 'CONTACTADO')
  assert.deepEqual(pendingToCompose().map((state) => state.leadId), [3, 2, 1])
})

test('la respuesta contesta su último mensaje con interés o pregunta', () => {
  useDatabase(open(':memory:'))
  inbound(9, '2026-10-20T15:00:00.000Z', 'PREGUNTA')
  inbound(9, '2026-10-21T15:00:00.000Z', 'INTERESADO')
  inbound(9, '2026-10-22T15:00:00.000Z', 'NO_INTERESADO')
  assert.equal(latestInterestedReply(9)?.body, 'Mensaje del 2026-10-21T15:00:00.000Z')
  assert.equal(latestInterestedReply(10), null)
})

test('las respuestas no gastan el cupo de correos y los toques sin enviar se pueden retirar', () => {
  useDatabase(open(':memory:'))
  const first = createDraft(5, 'La Espiga', 'EMAIL', 'hola@espiga.com')
  updateDraft({ ...first, status: 'ENVIADO', sentAt: '2026-10-20T15:00:00.000Z' })
  const reply = createDraft(5, 'La Espiga', 'EMAIL', 'hola@espiga.com', { touch: 0, parentId: first.id, kind: 'RESPUESTA', inboxId: 1 })
  updateDraft({ ...reply, status: 'ENVIADO', sentAt: '2026-10-20T18:00:00.000Z' })
  assert.equal(emailsUsedBetween('2026-10-20T05:00:00.000Z', '2026-10-21T05:00:00.000Z'), 1)

  const touch = createDraft(6, 'Otro', 'EMAIL', 'otro@negocio.com', { touch: 1, parentId: null })
  updateDraft({ ...touch, status: 'PROGRAMADO', sendAfter: '2026-10-22T15:00:00.000Z' })
  assert.deepEqual(unsentDraftsFor(6).map((draft) => draft.id), [touch.id])
  assert.equal(unsentDraftsFor(5).length, 0)
})

test('si se reinicia a mitad de una respuesta, el negocio vuelve a «por responder»', () => {
  useDatabase(open(':memory:'))
  lead(8, 'EN_REDACCION')
  const first = createDraft(8, 'La Espiga', 'WHATSAPP', '573001234567')
  updateDraft({ ...first, status: 'ENVIADO', sentAt: '2026-10-20T15:00:00.000Z' })
  createDraft(8, 'La Espiga', 'WHATSAPP', '573001234567', { touch: 0, parentId: first.id, kind: 'RESPUESTA', inboxId: 1 })
  assert.equal(recoverInterruptedComposition(), 1)
  assert.equal(getLeadState(8)?.stage, 'POR_RESPONDER')
  assert.equal(listDrafts(['DESCARTADO'])[0]?.kind, 'RESPUESTA')
})
