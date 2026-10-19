import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open, useDatabase } from '../db/database.js'
import { createDraft, dueEmails, emailsUsedBetween, lastEmailSendAt, updateDraft } from '../db/drafts.js'
import { evaluateDkim, evaluateDmarc, evaluateSpf } from './dnsChecks.js'
import { BRAND_ICON_URL, buildEmail } from './emailContent.js'

test('el correo HTML escapa el texto, separa párrafos y lleva la firma aparte', () => {
  const signature = 'Equipo Prismond\nwww.prismond.com\nWhatsApp: +57 316 692 8106'
  const { text, html } = buildEmail('Hola, equipo de <La Espiga> & Co.\nTe ofrecemos una consulta.', signature)
  assert.equal(text, `Hola, equipo de <La Espiga> & Co.\nTe ofrecemos una consulta.\n\n--\n${signature}`)
  assert.ok(html.includes('&lt;La Espiga&gt; &amp; Co.'))
  assert.equal((html.match(/<p /g) ?? []).length, 2)
  // La única imagen es el ícono de Prismond alojado en la web: sin píxeles de seguimiento.
  assert.equal(html.match(/<img /g)?.length, 1)
  assert.ok(html.includes(`src="${BRAND_ICON_URL}"`))
  assert.ok(html.includes('href="https://www.prismond.com"'))
  assert.ok(html.includes('href="https://wa.me/573166928106"'))
})

test('evalúa SPF, DKIM y DMARC del dominio', () => {
  assert.equal(evaluateSpf(['google-site-verification=x', 'v=spf1 include:_spf.mail.hostinger.com ~all']).state, 'ok')
  assert.equal(evaluateSpf(['v=spf1 include:_spf.google.com ~all']).state, 'warning')
  assert.equal(evaluateSpf(['v=spf1 a ~all', 'v=spf1 mx ~all']).state, 'warning')
  assert.equal(evaluateSpf([]).state, 'missing')
  assert.equal(evaluateDkim(['hostingermail-a']).state, 'ok')
  assert.equal(evaluateDkim([]).state, 'missing')
  assert.equal(evaluateDmarc(['v=DMARC1; p=none']).state, 'ok')
  assert.equal(evaluateDmarc([]).state, 'missing')
})

test('cupo de correos: cuenta enviados y programados del día, y sabe cuáles ya tocan', () => {
  useDatabase(open(':memory:'))
  const sent = createDraft(1, 'A', 'EMAIL', 'a@a.co')
  updateDraft({ ...sent, status: 'ENVIADO', sentAt: '2026-10-19T14:00:00.000Z' })
  const scheduled = createDraft(2, 'B', 'EMAIL', 'b@b.co')
  updateDraft({ ...scheduled, status: 'PROGRAMADO', sendAfter: '2026-10-19T15:00:00.000Z' })
  const chat = createDraft(3, 'C', 'WHATSAPP', '573001234567')
  updateDraft({ ...chat, status: 'ENVIADO', sentAt: '2026-10-19T14:30:00.000Z' })

  // Lunes 19 de octubre en Colombia: de 05:00 UTC del 19 a 05:00 UTC del 20.
  assert.equal(emailsUsedBetween('2026-10-19T05:00:00.000Z', '2026-10-20T05:00:00.000Z'), 2)
  assert.equal(lastEmailSendAt()?.toISOString(), '2026-10-19T15:00:00.000Z')
  assert.deepEqual(dueEmails('2026-10-19T14:59:00.000Z'), [])
  assert.equal(dueEmails('2026-10-19T15:00:00.000Z')[0]?.business, 'B')
})
