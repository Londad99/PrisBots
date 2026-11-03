import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Hono } from 'hono'
import { open, useDatabase } from '../db/database.js'
import { CLIENT_HEADER, localOnly } from '../localOnly.js'
import { isLoopback, isTailscale, isTailscaleHost } from './network.js'
import { hasValidSession, OPERATOR_COOKIE, readCookie, sessionToken, tryPin } from './operatorSession.js'

test('reconoce este equipo y la red de Tailscale, y nada más', () => {
  assert.ok(isLoopback('127.0.0.1') && isLoopback('::1') && isLoopback('::ffff:127.0.0.1'))
  assert.ok(isTailscale('100.101.102.103') && isTailscale('::ffff:100.64.0.1') && isTailscale('fd7a:115c:a1e0::1'))
  assert.ok(!isTailscale('100.63.0.1') && !isTailscale('100.128.0.1') && !isTailscale('192.168.1.20'))
  assert.ok(isTailscaleHost('100.101.102.103:5180') && isTailscaleHost('pc-leo.tail1234.ts.net:5180') && isTailscaleHost('pc-leo:5180'))
  assert.ok(!isTailscaleHost('evil.example:5180') && !isTailscaleHost('192.168.1.20:5180'))
})

test('el PIN abre la sesión; 5 fallos bloquean esa IP', () => {
  useDatabase(open(':memory:'))
  const now = 1_000_000
  assert.equal(tryPin('100.64.0.9', '1234', '').ok, false)
  for (let attempt = 0; attempt < 4; attempt++) assert.equal(tryPin('100.64.0.9', '0000', '1234', now).ok, false)
  const fifth = tryPin('100.64.0.9', '0000', '1234', now)
  assert.ok(!fifth.ok && /Demasiados/.test(fifth.message))
  // Bloqueada, ni con el PIN correcto; pasado el bloqueo, sí.
  assert.equal(tryPin('100.64.0.9', '1234', '1234', now + 60_000).ok, false)
  const later = tryPin('100.64.0.9', '1234', '1234', now + 16 * 60_000)
  assert.ok(later.ok)

  const cookie = `otra=1; ${OPERATOR_COOKIE}=${later.ok ? later.token : ''}`
  assert.equal(readCookie(cookie, OPERATOR_COOKIE), later.ok ? later.token : null)
  assert.ok(hasValidSession(cookie, '1234'))
  // Cambiar el PIN cierra las sesiones abiertas.
  assert.ok(!hasValidSession(cookie, '9999'))
  assert.notEqual(sessionToken('1234', 'a'), sessionToken('1234', 'b'))
})

const app = new Hono().basePath('/api').use(localOnly).all('*', (c) => c.text('ok'))

function call(path: string, headers: Record<string, string>, method = 'GET') {
  return app.request(`/api${path}`, { method, headers })
}

const fromTailscale = { host: '100.101.102.103:5180', [CLIENT_HEADER]: '100.90.1.2' }

test('la operadora solo llega a «Para enviar» y con sesión', async () => {
  useDatabase(open(':memory:'))
  assert.equal((await call('/access', fromTailscale)).status, 200)
  assert.equal((await call('/operator/drafts', fromTailscale)).status, 401)
  // Sus chats enviados, anotar la respuesta y la guía: también con sesión.
  assert.equal((await call('/operator/sent', fromTailscale)).status, 401)
  assert.equal((await call('/operator/quick-replies', fromTailscale)).status, 401)
  assert.equal((await call('/operator/assistant', fromTailscale)).status, 401)
  assert.equal((await call('/operator/assistant/messages', { ...fromTailscale, 'content-type': 'application/json' }, 'POST')).status, 401)
  assert.equal((await call('/operator/drafts/1/reply', { ...fromTailscale, 'content-type': 'application/json' }, 'POST')).status, 401)
  // Las respuestas del dueño, no.
  assert.equal((await call('/replies/manual', { ...fromTailscale, 'content-type': 'application/json' }, 'POST')).status, 403)
  assert.equal((await call('/settings', fromTailscale)).status, 403)
  assert.equal((await call('/outbox/1/send', { ...fromTailscale, 'content-type': 'application/json' }, 'POST')).status, 403)
  // La wifi de la casa u otra red: nada.
  assert.equal((await call('/access', { host: '192.168.1.5:5180', [CLIENT_HEADER]: '192.168.1.30' })).status, 403)
  // Desde Tailscale, el Origin tiene que ser el mismo equipo.
  assert.equal((await call('/access', { ...fromTailscale, origin: 'https://evil.example' })).status, 403)
})

test('en este equipo todo sigue igual', async () => {
  assert.equal((await call('/settings', { host: '127.0.0.1:4500' })).status, 200)
  assert.equal((await call('/settings', { host: '127.0.0.1:5180', [CLIENT_HEADER]: '::ffff:127.0.0.1' })).status, 200)
})
