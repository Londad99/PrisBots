import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextVariant } from '../agents/variants.js'
import { canMarkNotSeen } from '../execution/markSent.js'
import { computeVariantStats } from './variantStats.js'

test('alternativas: le toca la activa con menos mensajes, y la B alcanza a las demás', () => {
  assert.equal(nextVariant({}), 'A')
  assert.equal(nextVariant({ A: 1 }), 'B')
  assert.equal(nextVariant({ A: 1, B: 1 }), 'C')
  assert.equal(nextVariant({ A: 2, B: 2, C: 2 }), 'A')
  assert.equal(nextVariant({ A: 5, B: 0, C: 5 }), 'B')
  assert.equal(nextVariant({ A: 5, B: 0, C: 3 }, ['A', 'C']), 'C')
})

test('alternativas: cuenta respuestas e interesados por alternativa, sin las automáticas', () => {
  const stats = computeVariantStats(
    [
      { leadId: 1, variant: 'A' }, { leadId: 2, variant: 'A' }, { leadId: 3, variant: 'C' },
      { leadId: 4, variant: null }, { leadId: 5, variant: null },
    ],
    new Map([
      [1, ['INTERESADO']],
      [2, ['AUTOMATICA']],
      [3, [null]],
      [4, ['NO_INTERESADO']],
    ]),
  )
  const byId = new Map(stats.map((row) => [row.id, row]))
  assert.deepEqual(byId.get('A'), { id: 'A', label: 'Solo una pregunta', active: true, sent: 2, replied: 1, interested: 1 })
  assert.deepEqual(byId.get('C'), { id: 'C', label: 'Buscar al encargado', active: true, sent: 1, replied: 1, interested: 0 })
  assert.deepEqual(byId.get('B'), { id: 'B', label: 'Ofrecer el boceto', active: true, sent: 0, replied: 0, interested: 0 })
  assert.deepEqual(byId.get('ANTERIOR'), { id: 'ANTERIOR', label: 'Mensaje anterior', active: false, sent: 2, replied: 1, interested: 0 })
})

test('«No lo ha visto»: solo Instagram enviado y mientras dura la secuencia', () => {
  const sent = { channel: 'INSTAGRAM', status: 'ENVIADO' } as const
  assert.equal(canMarkNotSeen(sent, 'CONTACTADO'), true)
  assert.equal(canMarkNotSeen(sent, 'SEGUIMIENTO_PENDIENTE'), true)
  assert.equal(canMarkNotSeen(sent, 'RESPONDIO'), false)
  assert.equal(canMarkNotSeen(sent, 'SIN_RESPUESTA'), false)
  assert.equal(canMarkNotSeen({ channel: 'WHATSAPP', status: 'ENVIADO' }, 'CONTACTADO'), false)
  assert.equal(canMarkNotSeen({ channel: 'INSTAGRAM', status: 'APROBADO' }, 'CONTACTADO'), false)
})
