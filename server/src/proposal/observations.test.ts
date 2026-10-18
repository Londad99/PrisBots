import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ownerObservation, ownerObservations } from './observations.js'

test('la falta de web se dice en lenguaje natural, aunque venga como campo de la ficha', () => {
  assert.equal(ownerObservation('Web: no registrada'), 'Todavía no tienes página web propia')
  assert.equal(ownerObservation('No tiene página web registrada'), 'Todavía no tienes página web propia')
  assert.equal(
    ownerObservation('Solo cuenta con un linktree (https://linktr.ee/mokacucuta) y no tiene sitio web propio'),
    'Todavía no tienes página web propia; hoy usas un linktr.ee',
  )
})

test('pasa la tercera persona a tú y quita lo que suena duro', () => {
  assert.equal(ownerObservation('Los clientes no lo encuentran en Google'), 'Los clientes no te encuentran en Google')
  assert.equal(
    ownerObservation('Recibe pedidos y reservas exclusivamente por WhatsApp y redes sociales.'),
    'Recibes pedidos y reservas solo por WhatsApp y redes sociales',
  )
  assert.equal(ownerObservation('No sabe cuánta gente lo visita, decide a ciegas'), 'No sabes cuánta gente te visita')
  assert.equal(ownerObservation('Su web actual con WooCommerce no tiene botón de WhatsApp'), 'Tu web actual no tiene botón de WhatsApp')
  assert.equal(ownerObservation('Depende únicamente de redes sociales, sin datos de tráfico'), 'Dependes solo de redes sociales, sin saber cuánta gente te visita')
  assert.equal(
    ownerObservation('La página tarda en cargar y el diseño es anticuado, dificultando la experiencia móvil'),
    'La página tarda en cargar y el diseño se puede renovar, y en el celular cuesta usarla',
  )
})

test('omite otros campos copiados de la ficha y quita repetidas', () => {
  assert.equal(ownerObservation('Instagram: @negocio'), null)
  assert.equal(ownerObservation('Web: https://negocio.com'), null)
  assert.deepEqual(ownerObservations(['Web: no registrada', 'No tiene página web registrada', 'Tiene 120 reseñas']), [
    'Todavía no tienes página web propia',
    'Tienes 120 reseñas',
  ])
})
