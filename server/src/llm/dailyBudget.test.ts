import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod'
import { researchSchema } from '../agents/researchAnalyst.js'
import { composeReserve, COST, freesAt, remainingByKey } from './dailyBudget.js'
import { backupOrder, formatIssues } from './groq.js'

const LIMIT = 200_000
const at = (hour: number) => `2026-10-24T${String(hour).padStart(2, '0')}:00:00.000Z`

test('cupo del día: lo que queda por key, sin bajar de cero', () => {
  const uses = [
    { at: at(8), keyRole: 'A', tokens: 150_000 },
    { at: at(9), keyRole: 'A', tokens: 80_000 },
    { at: at(10), keyRole: 'B', tokens: 50_000 },
  ]
  assert.deepEqual(remainingByKey(uses, LIMIT), { A: 0, B: 150_000, C: 200_000 })
})

test('cupo del día: cuándo vuelve a alcanzar, a medida que las llamadas salen de la ventana de 24 h', () => {
  const uses = ['A', 'B', 'C'].flatMap((keyRole) => [
    { at: at(8), keyRole, tokens: 100_000 },
    { at: at(12), keyRole, tokens: 100_000 },
  ])
  // Las tres keys en cero: vuelve cuando sale la primera llamada (8:00 + 24 h).
  assert.equal(freesAt(uses, LIMIT, COST.message), new Date('2026-10-25T08:00:00.000Z').getTime())
  assert.equal(freesAt([], LIMIT, COST.message), null)
})

test('cupo del día: lo apartado para redactar crece con lo pendiente, con tope', () => {
  assert.equal(composeReserve(0, LIMIT), 0)
  assert.equal(composeReserve(5, LIMIT), 5 * COST.message)
  assert.equal(composeReserve(1_000, LIMIT), 0.6 * LIMIT * 3)
})

test('analista de prospección: acepta las formas que antes hacían fallar la respuesta', () => {
  const parsed = researchSchema.parse({
    tieneWeb: false,
    canales: ['pedidos', 'WHATSAPP', 'DELIVERY'],
    problemas: ['No tiene página propia', '• Los pedidos llegan por chat'],
    oportunidades: 'Que lo encuentren por lo que vende.',
    solucion: 'Paquete Presencia Digital: su propia página.',
    nivel: 'medio',
    paquete: 'presencia-digital',
  })
  assert.deepEqual(parsed.canales, ['PEDIDOS', 'DELIVERY'])
  assert.equal(parsed.problemas, '• No tiene página propia\n• Los pedidos llegan por chat')
  assert.equal(parsed.nivel, 'MEDIO')
  assert.equal(parsed.dudoso, false)
  assert.equal(parsed.fortalezasWeb, null)
})

test('un JSON que no cumple el esquema se explica en una línea, para el reintento', () => {
  const result = z.object({ nivel: z.enum(['BAJO', 'ALTO']), notas: z.array(z.number()) }).safeParse({ nivel: 'x', notas: 'y' })
  assert.equal(result.success, false)
  if (!result.success) assert.match(formatIssues(result.error), /nivel: .+; notas: .+/)
})

test('las keys de respaldo se turnan: cada llamada empieza por una distinta', () => {
  const firsts = [backupOrder(), backupOrder(), backupOrder()].map((order) => order[0])
  assert.deepEqual([...firsts].sort(), ['D', 'E', 'F'])
  assert.deepEqual([...backupOrder()].sort(), ['D', 'E', 'F'])
})
