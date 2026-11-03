import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assistantBase, freeModelsFrom, systemPrompt } from './assistant.js'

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

test('los modelos gratis son los de costo 0 de las cuentas conectadas, el de por defecto primero', () => {
  const free = { input: 0, output: 0 }
  const models = freeModelsFrom({
    connected: ['opencode'],
    default: { opencode: 'big-pickle' },
    all: [
      {
        id: 'opencode',
        models: {
          'glm-free': { id: 'glm-free', status: 'active', cost: free },
          'big-pickle': { id: 'big-pickle', status: 'active', cost: free },
          viejo: { id: 'viejo', status: 'deprecated', cost: free },
          pago: { id: 'pago', status: 'active', cost: { input: 1, output: 2 } },
        },
      },
      // Gratis, pero de una cuenta que no tiene conectada: no sirve.
      { id: 'otra', models: { gratis: { id: 'gratis', cost: free } } },
    ],
  })
  assert.deepEqual(models, [
    { providerID: 'opencode', modelID: 'big-pickle' },
    { providerID: 'opencode', modelID: 'glm-free' },
  ])
})
