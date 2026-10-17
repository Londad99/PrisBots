import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bouncedRecipient, isAutoReply, isBounce, matchSentEmail, stripQuoted, type InboundEmail, type SentEmailRef } from './inboundParsing.js'

const email = (overrides: Partial<InboundEmail>): InboundEmail => ({
  fromAddress: 'marta@laespiga.co', subject: 'Re: Una idea para La Espiga', text: 'Hola', messageId: '<r1@gmail.com>',
  inReplyTo: null, references: [], headers: {}, ...overrides,
})

const sent: SentEmailRef[] = [
  { draftId: 1, leadId: 10, business: 'La Espiga', recipient: 'marta@laespiga.co', messageId: '<abc@prismond.com>' },
  { draftId: 2, leadId: 11, business: 'Café Sol', recipient: 'info@cafesol.co', messageId: '<def@prismond.com>' },
]

test('detecta rebotes por el informe de entrega o por el remitente del sistema', () => {
  assert.equal(isBounce(email({ headers: { 'content-type': 'multipart/report; report-type=delivery-status' } })), true)
  assert.equal(isBounce(email({ fromAddress: 'MAILER-DAEMON@mx1.hostinger.com', subject: 'Undelivered Mail Returned to Sender' })), true)
  assert.equal(isBounce(email({})), false)
})

test('saca el destinatario que falló', () => {
  assert.equal(bouncedRecipient(email({ text: 'Final-Recipient: rfc822; Info@CafeSol.co\nStatus: 5.1.1' }), sent), 'info@cafesol.co')
  assert.equal(bouncedRecipient(email({ text: 'No se pudo entregar a info@cafesol.co: el buzón no existe' }), sent), 'info@cafesol.co')
})

test('reconoce respuestas automáticas', () => {
  assert.equal(isAutoReply(email({ headers: { 'auto-submitted': 'auto-replied' } })), true)
  assert.equal(isAutoReply(email({ subject: 'Respuesta automática: Una idea para La Espiga' })), true)
  assert.equal(isAutoReply(email({ headers: { 'auto-submitted': 'no' } })), false)
})

test('quita el mensaje citado y la firma del móvil', () => {
  const body = 'Sí, me interesa. ¿Cuándo hablamos?\n\nEnviado desde mi iPhone\n\nEl lun, 19 oct 2026 a las 9:00, Equipo Prismond escribió:\n> Hola, equipo de La Espiga'
  assert.equal(stripQuoted(body), 'Sí, me interesa. ¿Cuándo hablamos?')
  assert.equal(stripQuoted('Gracias, no.\n-----Mensaje original-----\nDe: contact@prismond.com'), 'Gracias, no.')
})

test('empareja la respuesta por el hilo y, si no hay, por el remitente', () => {
  assert.equal(matchSentEmail(email({ fromAddress: 'otro@x.co', inReplyTo: '<DEF@prismond.com>' }), sent)?.draftId, 2)
  assert.equal(matchSentEmail(email({ references: ['<x@y>', '<abc@prismond.com>'], fromAddress: 'otro@x.co' }), sent)?.draftId, 1)
  assert.equal(matchSentEmail(email({ fromAddress: 'Marta@LaEspiga.co' }), sent)?.draftId, 1)
  assert.equal(matchSentEmail(email({ fromAddress: 'desconocido@x.co' }), sent), null)
})
