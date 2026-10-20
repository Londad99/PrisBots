import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shouldRetryWhileWaking } from './crmClient.js'

test('mientras el CRM despierta se reintenta; una escritura que agotó el tiempo no', () => {
  assert.equal(shouldRetryWhileWaking('POST', { failure: 'CONNECTION' }), true)
  assert.equal(shouldRetryWhileWaking('GET', { status: 503 }), true)
  assert.equal(shouldRetryWhileWaking('PUT', { status: 502 }), true)
  assert.equal(shouldRetryWhileWaking('GET', { failure: 'TIMEOUT' }), true)
  assert.equal(shouldRetryWhileWaking('POST', { failure: 'TIMEOUT' }), false)
  assert.equal(shouldRetryWhileWaking('GET', { status: 200 }), false)
  assert.equal(shouldRetryWhileWaking('GET', { status: 500 }), false)
})
