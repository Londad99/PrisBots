import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  exhaustedUntil, inLane, isExhausted, limitKind, markExhausted, minuteWaitMs, parseDuration, resetLanes, tryAgainIn, updateFromHeaders,
} from './groqLimits.js'

test('lee las duraciones que da Groq', () => {
  assert.equal(parseDuration('7.66s'), 7660)
  assert.equal(parseDuration('7m12.5s'), 432_500)
  assert.equal(parseDuration('1h2m3s'), 3_723_000)
  assert.equal(parseDuration('250ms'), 250)
  assert.equal(parseDuration(null), null)
})

test('distingue el límite por minuto del cupo del día', () => {
  const day = 'Rate limit reached for model `openai/gpt-oss-120b` on tokens per day (TPD): Limit 200000, Used 199500. Please try again in 7m12.5s.'
  const minute = 'Rate limit reached for model `openai/gpt-oss-120b` on tokens per minute (TPM): Limit 8000, Used 7900. Please try again in 1.2s.'
  assert.equal(limitKind(day), 'DAY')
  assert.equal(limitKind(minute), 'MINUTE')
  assert.equal(tryAgainIn(day), 432_500)
})

test('aparta la key sin cupo del día y dice hasta cuándo no queda ninguna', () => {
  resetLanes()
  const now = 1_000_000
  markExhausted('A', 'gpt', now + 60_000)
  assert.equal(isExhausted('A', 'gpt', now), true)
  assert.equal(isExhausted('A', 'otro-modelo', now), false)
  assert.equal(exhaustedUntil(['A', 'C'], 'gpt', now), null)
  markExhausted('C', 'gpt', now + 30_000)
  assert.equal(exhaustedUntil(['A', 'C'], 'gpt', now), now + 30_000)
  assert.equal(exhaustedUntil(['A', 'C'], 'gpt', now + 30_001), null)
})

test('espera a que se renueve el minuto si quedan pocos tokens', () => {
  resetLanes()
  const now = 5_000_000
  updateFromHeaders('B', 'qwen', new Headers({ 'x-ratelimit-remaining-tokens': '9000', 'x-ratelimit-reset-tokens': '2s' }), now)
  assert.equal(minuteWaitMs('B', 'qwen', now), 0)
  updateFromHeaders('B', 'qwen', new Headers({ 'x-ratelimit-remaining-tokens': '1200', 'x-ratelimit-reset-tokens': '7.5s' }), now)
  assert.equal(minuteWaitMs('B', 'qwen', now), 7500)
  assert.equal(minuteWaitMs('B', 'qwen', now + 8000), 0)
})

test('las llamadas a la misma key y modelo van en fila, una tras otra', async () => {
  resetLanes()
  const order: string[] = []
  const slow = (label: string, ms: number) => inLane('A', 'gpt', async () => {
    order.push(`inicio ${label}`)
    await new Promise((resolve) => setTimeout(resolve, ms))
    order.push(`fin ${label}`)
  })
  await Promise.all([slow('1', 30), slow('2', 1)])
  assert.deepEqual(order, ['inicio 1', 'fin 1', 'inicio 2', 'fin 2'])
  // Una llamada que falla no traba la fila.
  await assert.rejects(inLane('A', 'gpt', () => Promise.reject(new Error('falla'))))
  assert.equal(await inLane('A', 'gpt', () => Promise.resolve('sigue')), 'sigue')
})
