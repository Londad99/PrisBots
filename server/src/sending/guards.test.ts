import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open, useDatabase } from '../db/database.js'
import { createDraft, updateDraft } from '../db/drafts.js'
import { insertInboxMessage } from '../db/inbox.js'
import { evaluateBlocklists, evaluateDomainAge, domainReady, type DnsCheck } from '../mail/dnsChecks.js'
import { bounceStats, checkBounceRate, coldEmailPause, resumeColdEmails } from './bounceGuard.js'
import { guideShinglesFrom, presendProblems } from './presendGate.js'

const GUIDE = 'Nunca prometas resultados ni cifras que no estén en la ficha del negocio ni en los datos aprobados. Ejemplo: «Si prefieres que no te escribamos más, solo dime y no volvemos a escribirte nunca.»'
const context = { ownDomain: 'prismond.com', guideShingles: guideShinglesFrom(GUIDE) }
const chat = (body: string) => ({ channel: 'WHATSAPP' as const, recipient: '573001234567', subject: null, body })

test('la revisión final deja pasar un mensaje normal', () => {
  assert.deepEqual(presendProblems(chat('Hola, La Espiga. Vimos que reciben pedidos por WhatsApp. ¿Te cuento en 5 minutos?'), context), [])
  // Lo nuestro y la frase de ejemplo de la guía (entre comillas) sí valen.
  assert.deepEqual(presendProblems(chat('Escríbenos a contact@prismond.com o mira prismond.com. Si prefieres que no te escribamos más, solo dime y no volvemos a escribirte nunca.'), context), [])
  const email = { channel: 'EMAIL' as const, recipient: 'hola@laespiga.co', subject: 'Tu web', body: 'Vimos laespiga.co y nos gustó.' }
  assert.deepEqual(presendProblems(email, context), [])
})

test('la revisión final retiene enlaces ajenos, guías copiadas y plantillas sin llenar', () => {
  assert.match(presendProblems(chat('Entra a https://bit.ly/x para ver la oferta.'), context).join(' '), /bit\.ly/)
  assert.match(presendProblems(chat('Visita evil-shop.com hoy.'), context).join(' '), /evil-shop\.com/)
  assert.match(presendProblems(chat('Escribe a ventas@otro.com'), context).join(' '), /otro\.com/)
  assert.match(presendProblems(chat('Entra a mitienda punto com'), context).join(' '), /punto com/)
  assert.match(presendProblems(chat('Nunca prometas resultados ni cifras que no estén en la ficha del negocio.'), context).join(' '), /guías/)
  assert.match(presendProblems(chat('Hola {{nombre}}, ¿cómo vas?'), context).join(' '), /plantilla/)
})

test('los mensajes de ejemplo de la guía se pueden imitar; las instrucciones no', () => {
  const guide = '## Cómo hablar\nNunca menciones la ficha interna ni el ángulo que elegiste para este negocio en particular.\n## Ejemplos aprobados\n### Casa Tinto\nSomos el Equipo Prismond y ayudamos a negocios de Colombia a vender más por internet.\n'
  const withExamples = { ownDomain: 'prismond.com', guideShingles: guideShinglesFrom(guide) }
  assert.deepEqual(presendProblems(chat('Hola. Somos el Equipo Prismond y ayudamos a negocios de Colombia a vender más por internet.'), withExamples), [])
  assert.equal(presendProblems(chat('Nunca menciones la ficha interna ni el ángulo que elegiste para este negocio en particular.'), withExamples).length, 1)
})

function coldEmailSent(leadId: number, sentAt: string): number {
  const draft = createDraft(leadId, `Negocio ${leadId}`, 'EMAIL', `n${leadId}@ejemplo.co`)
  updateDraft({ ...draft, status: 'ENVIADO', sentAt })
  return draft.id
}

function bounce(draftId: number, leadId: number): void {
  insertInboxMessage({
    messageId: `<rebote-${draftId}@x>`, inReplyTo: null, fromAddress: 'mailer-daemon@x.com', fromName: null, subject: 'Undelivered',
    receivedAt: new Date().toISOString(), body: '', kind: 'REBOTE', channel: 'EMAIL', draftId, leadId, business: null, status: 'NUEVA',
  })
}

test('3 rebotes en los últimos correos en frío pausan; reanudar cuenta de cero', () => {
  useDatabase(open(':memory:'))
  const ids = Array.from({ length: 10 }, (_, index) => coldEmailSent(index + 1, `2026-10-2${index % 3}T15:00:00.000Z`))
  bounce(ids[0] ?? 0, 1)
  bounce(ids[1] ?? 0, 2)
  assert.equal(checkBounceRate(), false)
  bounce(ids[2] ?? 0, 3)
  assert.deepEqual(bounceStats(), { sent: 10, bounced: 3 })
  assert.equal(checkBounceRate(), true)
  assert.match(coldEmailPause()?.reason ?? '', /3 de los últimos 10/)

  resumeColdEmails(new Date('2026-10-26T00:00:00.000Z'))
  assert.equal(coldEmailPause(), null)
  assert.deepEqual(bounceStats(), { sent: 0, bounced: 0 })
})

test('dominio: listas negras, antigüedad y veredicto', () => {
  assert.equal(evaluateBlocklists([{ name: 'Spamhaus DBL', addresses: [] }, { name: 'SURBL', addresses: [] }]).state, 'ok')
  assert.equal(evaluateBlocklists([{ name: 'Spamhaus DBL', addresses: ['127.0.1.2'] }]).state, 'missing')
  assert.equal(evaluateBlocklists([{ name: 'SURBL', addresses: ['127.0.0.8'] }]).state, 'missing')
  // Spamhaus no responde por un DNS público: avisa, no acusa.
  assert.equal(evaluateBlocklists([{ name: 'Spamhaus DBL', addresses: ['127.255.255.254'] }]).state, 'warning')
  assert.equal(evaluateBlocklists([{ name: 'SURBL', addresses: null }]).state, 'warning')

  assert.equal(evaluateDomainAge(400).state, 'ok')
  assert.equal(evaluateDomainAge(10).state, 'warning')
  assert.equal(evaluateDomainAge(null).state, 'warning')

  const ok: DnsCheck = { record: 'SPF', state: 'ok', detail: '' }
  const unknownList: DnsCheck = { record: 'LISTAS_NEGRAS', state: 'warning', detail: '' }
  assert.equal(domainReady([ok, unknownList], 400), true)
  assert.equal(domainReady([ok], 10), false)
  assert.equal(domainReady([ok, { record: 'DKIM', state: 'missing', detail: '' }], 400), false)
})
