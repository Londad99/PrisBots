import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextRunAt, shouldRun, withinWorkHours } from './autopilot.js'

// 20 de octubre de 2026. Colombia es UTC−5: las 7:00 allá son las 12:00 UTC.
const at = (iso: string) => new Date(iso)

test('trabaja de 7:00 a 21:00 de Colombia', () => {
  assert.equal(withinWorkHours(at('2026-10-20T11:59:00Z')), false) // 6:59
  assert.equal(withinWorkHours(at('2026-10-20T12:00:00Z')), true) // 7:00
  assert.equal(withinWorkHours(at('2026-10-21T01:59:00Z')), true) // 20:59
  assert.equal(withinWorkHours(at('2026-10-21T02:00:00Z')), false) // 21:00
})

test('la primera vuelta es 2 minutos después de encender y luego cada intervalo', () => {
  const startedAt = at('2026-10-20T15:00:00Z').getTime()
  assert.equal(nextRunAt(null, startedAt, 60), startedAt + 2 * 60_000)
  assert.equal(nextRunAt(startedAt, startedAt, 60), startedAt + 60 * 60_000)
})

test('solo corre encendido, en horario, sin otra vuelta en marcha y cuando ya toca', () => {
  const startedAt = at('2026-10-20T15:00:00Z').getTime()
  const base = { enabled: true, running: false, lastRunAt: null, startedAt, intervalMinutes: 60 }
  const now = at('2026-10-20T15:03:00Z')
  assert.equal(shouldRun(now, base), true)
  assert.equal(shouldRun(at('2026-10-20T15:01:00Z'), base), false)
  assert.equal(shouldRun(now, { ...base, enabled: false }), false)
  assert.equal(shouldRun(now, { ...base, running: true }), false)
  assert.equal(shouldRun(at('2026-10-21T03:00:00Z'), base), false) // 22:00 en Colombia
  assert.equal(shouldRun(now, { ...base, lastRunAt: at('2026-10-20T14:30:00Z').getTime() }), false)
  assert.equal(shouldRun(now, { ...base, lastRunAt: at('2026-10-20T14:00:00Z').getTime() }), true)
})
