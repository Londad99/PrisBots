import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open, useDatabase } from '../db/database.js'
import { emailIn, replyContactFor, saveReplyContact } from './replyContact.js'

test('saca el correo de lo que dijo, sin tomar los nuestros', () => {
  assert.equal(emailIn('Puedes enviarnos tu propuesta a través del correo: Mercadeo@RodbergGroup.com ¡Estamos para servirte!'), 'mercadeo@rodberggroup.com')
  assert.equal(emailIn('Escríbele a ana@prismond.com'), null)
  assert.equal(emailIn('Sí, mándamela'), null)
})

test('guarda a qué correo va la propuesta de un negocio', () => {
  useDatabase(open(':memory:'))
  assert.equal(replyContactFor(7), null)
  saveReplyContact(7, ' Mercadeo@Negocio.com ')
  assert.deepEqual(replyContactFor(7), { channel: 'EMAIL', recipient: 'mercadeo@negocio.com' })
})
