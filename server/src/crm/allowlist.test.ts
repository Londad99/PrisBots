import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isAllowed } from './allowlist.js'

test('permite los endpoints de la lista, con o sin query', () => {
  assert.equal(isAllowed('GET', '/api/review'), true)
  assert.equal(isAllowed('GET', '/api/review?page=0&size=10'), true)
  assert.equal(isAllowed('PATCH', '/api/leads/42/status'), true)
  assert.equal(isAllowed('POST', '/api/leads/42/interactions'), true)
})

test('rechaza métodos no listados aunque la ruta exista', () => {
  assert.equal(isAllowed('PUT', '/api/leads/42/research/1'), false)
  assert.equal(isAllowed('PUT', '/api/users/1'), false)
  assert.equal(isAllowed('POST', '/api/leads/42/status'), false)
})

test('rechaza rutas fuera de la lista y variaciones con trucos', () => {
  assert.equal(isAllowed('GET', '/api/users'), false)
  assert.equal(isAllowed('POST', '/api/proposals'), false)
  assert.equal(isAllowed('PATCH', '/api/leads/abc/status'), false)
  assert.equal(isAllowed('PATCH', '/api/leads/42/status/../../users'), false)
  assert.equal(isAllowed('GET', '/api/leads/42/research/extra'), false)
})
