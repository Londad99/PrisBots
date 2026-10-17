import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Hono } from 'hono'
import { localOnly } from './localOnly.js'

const app = new Hono().use(localOnly).all('/x', (c) => c.text('ok'))

function call(headers: Record<string, string>, method = 'GET') {
  return app.request('/x', { method, headers })
}

test('acepta la interfaz local', async () => {
  assert.equal((await call({ host: '127.0.0.1:4500' })).status, 200)
  assert.equal((await call({ host: 'localhost:5180', origin: 'http://localhost:5180' })).status, 200)
  const write = await call({ host: '127.0.0.1:4500', 'content-type': 'application/json' }, 'PUT')
  assert.equal(write.status, 200)
})

test('rechaza otro Host (DNS rebinding) u otro Origin', async () => {
  assert.equal((await call({ host: 'evil.example:4500' })).status, 403)
  assert.equal((await call({ host: '127.0.0.1:4500', origin: 'https://evil.example' })).status, 403)
})

test('rechaza escrituras que no sean JSON', async () => {
  const form = await call({ host: '127.0.0.1:4500', 'content-type': 'text/plain' }, 'PUT')
  assert.equal(form.status, 415)
})
