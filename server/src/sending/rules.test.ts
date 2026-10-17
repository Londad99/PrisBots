import assert from 'node:assert/strict'
import { test } from 'node:test'
import { colombiaDayBounds, colombiaTime, isBusinessTime, nextBusinessTime, nextSendSlot, warmupWeekIndex } from './rules.js'

// 2026-10-16 es viernes. 13:00 UTC = 8:00 en Colombia.
const at = (iso: string) => new Date(iso)

test('convierte a hora de Colombia (UTC−5)', () => {
  assert.deepEqual(colombiaTime(at('2026-10-17T02:30:00Z')), { date: '2026-10-16', weekday: 5, hour: 21.5 })
  assert.deepEqual(colombiaDayBounds('2026-10-16'), { start: '2026-10-16T05:00:00.000Z', end: '2026-10-17T05:00:00.000Z' })
})

test('horario hábil: lunes a viernes de 8 a 17 en Colombia', () => {
  assert.equal(isBusinessTime(at('2026-10-16T13:00:00Z')), true) // viernes 8:00
  assert.equal(isBusinessTime(at('2026-10-16T21:59:00Z')), true) // viernes 16:59
  assert.equal(isBusinessTime(at('2026-10-16T22:00:00Z')), false) // viernes 17:00
  assert.equal(isBusinessTime(at('2026-10-17T15:00:00Z')), false) // sábado
})

test('el siguiente momento hábil salta noches y fines de semana', () => {
  assert.equal(nextBusinessTime(at('2026-10-16T11:00:00Z')).toISOString(), '2026-10-16T13:00:00.000Z') // viernes 6:00 → 8:00
  assert.equal(nextBusinessTime(at('2026-10-16T23:00:00Z')).toISOString(), '2026-10-19T13:00:00.000Z') // viernes 18:00 → lunes 8:00
  assert.equal(nextBusinessTime(at('2026-10-18T15:00:00Z')).toISOString(), '2026-10-19T13:00:00.000Z') // domingo → lunes
})

test('semana de calentamiento desde el primer correo real', () => {
  assert.equal(warmupWeekIndex(null, '2026-10-16'), 0)
  assert.equal(warmupWeekIndex('2026-10-16', '2026-10-22'), 0)
  assert.equal(warmupWeekIndex('2026-10-16', '2026-10-23'), 1)
  assert.equal(warmupWeekIndex('2026-10-16', '2026-11-20'), 5)
})

test('el próximo envío respeta la separación, el horario y el cupo del día', () => {
  const base = { random: () => 0, quotaForDay: () => 2 }
  // Separación mínima de 4 minutos desde el último.
  const spaced = nextSendSlot({ ...base, now: at('2026-10-16T14:00:00Z'), lastSendAt: at('2026-10-16T13:58:00Z'), usedByDay: () => 0 })
  assert.equal(spaced?.toISOString(), '2026-10-16T14:02:00.000Z')
  // Viernes lleno → lunes a las 8.
  const full = nextSendSlot({ ...base, now: at('2026-10-16T14:00:00Z'), lastSendAt: null, usedByDay: (date) => (date === '2026-10-16' ? 2 : 0) })
  assert.equal(full?.toISOString(), '2026-10-19T13:00:00.000Z')
  // Sin cupo nunca → null.
  assert.equal(nextSendSlot({ ...base, now: at('2026-10-16T14:00:00Z'), lastSendAt: null, usedByDay: () => 0, quotaForDay: () => 0 }), null)
})
