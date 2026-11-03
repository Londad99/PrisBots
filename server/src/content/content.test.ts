import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { parseQuickReplies } from './content.js'

test('lee las respuestas rápidas: título, cómo registrarla, texto para copiar y nota', () => {
  const replies = parseQuickReplies(`# Respuestas rápidas

Intro que no es una respuesta.

## ¿Dónde están?

Regístrala como: Hizo una pregunta

> Somos de Colombia.
> Trabajamos por WhatsApp.

No inventes una dirección.

## Sin texto para copiar

Regístrala como: Otra cosa
`)
  assert.deepEqual(replies, [
    { title: '¿Dónde están?', registerAs: 'Hizo una pregunta', reply: 'Somos de Colombia.\nTrabajamos por WhatsApp.', note: 'No inventes una dirección.' },
  ])
})

test('la guía de Ana trae respuestas para copiar', async () => {
  const guide = await readFile(new URL('../../../contenido/respuestas-rapidas.md', import.meta.url), 'utf8')
  const replies = parseQuickReplies(guide)
  assert.ok(replies.length >= 5)
  assert.ok(replies.every((reply) => reply.registerAs !== null))
})
