import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recipientDoubt } from './recipientCheck.js'

const none = new Set<string>()
const doubt = (channel: string, recipient: string, business: string, confirmed = none) => recipientDoubt({ channel, recipient, business }, confirmed)

test('un Gmail con solo el nombre de pila del negocio no basta', () => {
  assert.ok(doubt('EMAIL', 'hellogladysb@gmail.com', 'Heladeria Gladys'))
})

test('un Instagram con solo una palabra del rubro no basta («Centro» ≠ «Cafetería Centro»)', () => {
  assert.ok(doubt('INSTAGRAM', 'unicentro.cucuta', 'Cafetería Centro'))
  assert.equal(doubt('INSTAGRAM', 'dcoffee___', 'D Coffee'), null)
})

test('un correo personal sin nada del nombre se retiene; con el nombre, no', () => {
  assert.ok(doubt('EMAIL', 'companiadecarnes@gmail.com', 'Restaurante Ank'))
  assert.equal(doubt('EMAIL', 'boquitascucuta@gmail.com', 'Heladería Boquitas'), null)
  assert.equal(doubt('INSTAGRAM', 'vagamond_restaurante', 'Vagamonde'), null)
})

test('dominio propio, WhatsApp y contactos confirmados no se revisan', () => {
  assert.equal(doubt('EMAIL', 'info@otrodominio.com', 'Restaurante Ank'), null)
  assert.equal(doubt('WHATSAPP', '573001234567', 'Restaurante Ank'), null)
  assert.equal(doubt('EMAIL', 'companiadecarnes@gmail.com', 'Restaurante Ank', new Set(['companiadecarnes@gmail.com'])), null)
})
