import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assistantBase, systemPrompt } from './assistant.js'

test('el asistente es el OpenCode de quien pide, en su propia IP', () => {
  assert.equal(assistantBase('100.90.1.2'), 'http://100.90.1.2:4096')
  assert.equal(assistantBase('::ffff:127.0.0.1'), 'http://127.0.0.1:4096')
  assert.equal(assistantBase('fd7a:115c:a1e0::1'), 'http://[fd7a:115c:a1e0::1]:4096')
})

test('las instrucciones llevan cómo responder, la guía de Ana y los paquetes', async () => {
  const prompt = await systemPrompt()
  assert.match(prompt, /Clasificación/)
  assert.match(prompt, /## Respuestas rápidas de la guía/)
  assert.match(prompt, /¿Dónde están ubicados\?/)
  assert.match(prompt, /## Paquetes de Prismond/)
})
