import assert from 'node:assert/strict'
import { test } from 'node:test'
import { colombiaDaysBetween, nextSequenceStep, threadSubject } from './rules.js'

// Primer mensaje: lunes 19 de octubre de 2026, 10:00 en Colombia (15:00 UTC).
const first = { touch: 0, sentAt: '2026-10-19T15:00:00.000Z' }
const at = (iso: string) => new Date(iso)

test('cuenta días de calendario de Colombia, no horas', () => {
  // Lunes 21:00 en Colombia = martes 02:00 UTC: sigue siendo el mismo día en Colombia.
  assert.equal(colombiaDaysBetween(at('2026-10-19T15:00:00Z'), at('2026-10-20T02:00:00Z')), 0)
  assert.equal(colombiaDaysBetween(at('2026-10-19T15:00:00Z'), at('2026-10-22T13:00:00Z')), 3)
})

test('toque 1 el día 3, toque 2 el día 7 y toque 3 el día 14', () => {
  assert.deepEqual(nextSequenceStep([first], at('2026-10-21T20:00:00Z')), { kind: 'WAIT' })
  assert.deepEqual(nextSequenceStep([first], at('2026-10-22T13:00:00Z')), { kind: 'TOUCH', touch: 1 })
  const afterOne = [first, { touch: 1, sentAt: '2026-10-22T14:00:00.000Z' }]
  assert.deepEqual(nextSequenceStep(afterOne, at('2026-10-25T14:00:00Z')), { kind: 'WAIT' })
  assert.deepEqual(nextSequenceStep(afterOne, at('2026-10-26T14:00:00Z')), { kind: 'TOUCH', touch: 2 })
  const afterTwo = [...afterOne, { touch: 2, sentAt: '2026-10-26T14:00:00.000Z' }]
  assert.deepEqual(nextSequenceStep(afterTwo, at('2026-11-02T14:00:00Z')), { kind: 'TOUCH', touch: 3 })
})

test('termina sin respuesta una semana después del último toque', () => {
  const all = [first, { touch: 1, sentAt: '2026-10-22T14:00:00.000Z' }, { touch: 2, sentAt: '2026-10-26T14:00:00.000Z' }, { touch: 3, sentAt: '2026-11-02T14:00:00.000Z' }]
  assert.deepEqual(nextSequenceStep(all, at('2026-11-08T14:00:00Z')), { kind: 'WAIT' })
  assert.deepEqual(nextSequenceStep(all, at('2026-11-09T14:00:00Z')), { kind: 'FINISH' })
  assert.deepEqual(nextSequenceStep([], at('2026-11-09T14:00:00Z')), { kind: 'WAIT' })
})

test('los toques por correo van en el mismo hilo', () => {
  assert.equal(threadSubject('Una idea para La Espiga'), 'Re: Una idea para La Espiga')
  assert.equal(threadSubject('Re: Una idea para La Espiga'), 'Re: Una idea para La Espiga')
})
