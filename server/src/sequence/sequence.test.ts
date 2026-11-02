import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDeliverability } from '../agents/deliverabilityQa.js'
import { open, useDatabase } from '../db/database.js'
import { createDraft, sentThread, updateDraft } from '../db/drafts.js'
import { getLeadState, saveLeadState } from '../db/leadState.js'
import { runSequenceCheck } from './sequenceJob.js'

const words = (count: number) => Array.from({ length: count }, (_, index) => `palabra${index}`).join(' ')
const context = (touch: number) => ({ businessName: 'La Espiga', contactName: null, touch })

test('QA de los toques: traen algo nuevo, sin consulta, y la despedida no necesita pregunta', () => {
  const tip = `Un consejo para La Espiga: ${words(18)}. ¿Te sirvió?`
  assert.deepEqual(checkDeliverability({ subject: null, body: tip }, 'WHATSAPP', context(1)), [])
  // El primer mensaje por chat sí se presenta como Ana.
  assert.ok(checkDeliverability({ subject: null, body: tip }, 'WHATSAPP', context(0)).some((p) => p.includes('soy Ana')))
  // El «¿pudiste verlo?» con la consulta de antes ya no va: la consulta es para cuando responda.
  const reminder = `Hola, equipo de La Espiga. ${words(10)}. ¿Pudiste verlo? Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros.`
  assert.ok(checkDeliverability({ subject: null, body: reminder }, 'WHATSAPP', context(1)).some((p) => p.includes('ofrezcas la consulta')))

  const farewell = `No te escribo más por ahora. ${words(10)}. Si algún día quieres tu página, aquí estoy. ¡Éxitos con La Espiga!`
  assert.deepEqual(checkDeliverability({ subject: null, body: farewell }, 'WHATSAPP', context(3)), [])
  assert.ok(checkDeliverability({ subject: null, body: farewell }, 'WHATSAPP', context(2)).some((p) => p.includes('pregunta')))
})

test('el programador marca el toque pendiente cuando llega el día', async () => {
  useDatabase(open(':memory:'))
  saveLeadState({
    leadId: 7, businessName: 'La Espiga', stage: 'CONTACTADO', channel: 'WHATSAPP', dossierHash: 'h', valueScore: 70, valueReason: null,
    likelyPackage: 'presencia-digital', responseScore: 70, responseReason: null, priorityScore: 70, scoredAt: null, updatedAt: 'x',
  })
  const first = createDraft(7, 'La Espiga', 'WHATSAPP', '573001234567')
  updateDraft({ ...first, status: 'ENVIADO', body: 'Hola', sentAt: '2026-10-19T15:00:00.000Z' })

  assert.deepEqual(await runSequenceCheck(new Date('2026-10-21T15:00:00Z')), { dueTouches: 0, finished: 0 })
  assert.equal(getLeadState(7)?.stage, 'CONTACTADO')
  assert.deepEqual(await runSequenceCheck(new Date('2026-10-22T15:00:00Z')), { dueTouches: 1, finished: 0 })
  assert.equal(getLeadState(7)?.stage, 'SEGUIMIENTO_PENDIENTE')

  // El toque queda en el mismo hilo que el primer mensaje.
  const touch = createDraft(7, 'La Espiga', 'WHATSAPP', '573001234567', { touch: 1, parentId: first.id })
  updateDraft({ ...touch, status: 'ENVIADO', body: '¿Pudiste verlo?', sentAt: '2026-10-22T16:00:00.000Z' })
  assert.deepEqual(sentThread(7).map((draft) => draft.touch), [0, 1])
})
