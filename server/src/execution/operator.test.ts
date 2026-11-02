import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open, useDatabase } from '../db/database.js'
import { createDraft, getDraft, updateDraft, type DraftRecord } from '../db/drafts.js'
import { getLeadState, saveLeadState } from '../db/leadState.js'
import { hasGoogleView, hasOwnWebsite, hasSketch, ratingToShow } from '../proposal/visualsForDraft.js'
import { redraftAll } from './markSent.js'
import { formatMobile, renderOperatorHtml, targetLabel } from './operatorFile.js'

function lead(leadId: number): void {
  saveLeadState({
    leadId, businessName: `Negocio ${leadId}`, stage: 'LISTO_PARA_ENVIAR', channel: 'INSTAGRAM', dossierHash: 'h', valueScore: 70,
    valueReason: null, likelyPackage: 'presencia-digital', responseScore: 70, responseReason: null,
    priorityScore: 70, scoredAt: null, updatedAt: 'x',
  })
}

function withStatus(draft: DraftRecord, status: DraftRecord['status']): DraftRecord {
  const next = { ...draft, status, body: 'Hola, equipo de Rancho y Leña.\nSi prefieres que no te escribamos más, avísanos.' }
  updateDraft(next)
  return next
}

test('imágenes: el boceto en la respuesta por chat, Google en el día 7 sin página propia, y nunca una nota baja', () => {
  assert.equal(hasSketch({ channel: 'INSTAGRAM', kind: 'RESPUESTA' }), true)
  assert.equal(hasSketch({ channel: 'EMAIL', kind: 'RESPUESTA' }), false)
  assert.equal(hasSketch({ channel: 'WHATSAPP', kind: 'CONTACTO' }), false)
  assert.equal(hasGoogleView({ channel: 'WHATSAPP', kind: 'CONTACTO', touch: 2 }), true)
  assert.equal(hasGoogleView({ channel: 'WHATSAPP', kind: 'CONTACTO', touch: 0 }), false)
  assert.equal(hasGoogleView({ channel: 'EMAIL', kind: 'CONTACTO', touch: 2 }), false)
  assert.equal(hasOwnWebsite({ website: null, research: null }), false)
  assert.equal(hasOwnWebsite({ website: 'https://pan.co', research: null }), true)
  assert.deepEqual(ratingToShow({ googleMaps: { rating: 4.6, reviews: 4107, level: 'FUERTE', strong: true } }), { rating: 4.6, reviews: 4107 })
  assert.equal(ratingToShow({ googleMaps: { rating: 3.4, reviews: 300, level: 'NOTA_BAJA', strong: false } }), null)
})

test('archivo del operador: a quién escribir como lo buscaría, con botones para copiar y el texto escapado', async () => {
  useDatabase(open(':memory:'))
  assert.equal(formatMobile('573001234567'), '+57 300 123 4567')
  assert.equal(targetLabel({ channel: 'WHATSAPP', recipient: '573001234567' }), 'WhatsApp +57 300 123 4567')
  assert.equal(targetLabel({ channel: 'INSTAGRAM', recipient: 'ranchoylena' }), 'Instagram @ranchoylena')
  const drafts = [
    withStatus(createDraft(1, 'Rancho y Leña', 'INSTAGRAM', 'ranchoylena'), 'APROBADO'),
    withStatus(createDraft(2, 'Moda Alba', 'WHATSAPP', '573001234567'), 'APROBADO'),
  ]
  const page = { ...drafts[1]!, id: 99, business: 'Moda <Alba> & Cía' }
  const html = await renderOperatorHtml([...drafts, page], '25 de octubre de 2026', 'tanda')
  assert.match(html, /^<!doctype html>/)
  assert.match(html, /Rancho y Leña/)
  assert.match(html, /Instagram @ranchoylena/)
  assert.match(html, /href="https:\/\/wa\.me\/573001234567"/)
  assert.match(html, /data-copy-text/)
  assert.match(html, /Moda &lt;Alba&gt; &amp; Cía/)
  assert.doesNotMatch(html, /<Alba>/)
})

test('«Redactar de nuevo todos»: retira lo aprobado y lo aplazado, y no toca lo enviado', () => {
  useDatabase(open(':memory:'))
  for (const id of [1, 2, 3]) lead(id)
  const ready = withStatus(createDraft(1, 'Uno', 'INSTAGRAM', 'uno'), 'APROBADO')
  const postponed = withStatus(createDraft(2, 'Dos', 'INSTAGRAM', 'dos'), 'APLAZADO')
  const sent = withStatus(createDraft(3, 'Tres', 'INSTAGRAM', 'tres'), 'ENVIADO')
  assert.equal(redraftAll(), 2)
  assert.equal(getDraft(ready.id)?.status, 'DESCARTADO')
  assert.equal(getDraft(postponed.id)?.status, 'DESCARTADO')
  assert.equal(getDraft(sent.id)?.status, 'ENVIADO')
  assert.equal(getLeadState(1)?.stage, 'SELECCIONADO')
})
