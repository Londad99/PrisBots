import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cardInitials, cardName, CARD_SIZE, ratingLine, renderCard } from './card.js'

test('tarjeta: el nombre como se dice al hablar, las iniciales sin conectores y la nota a la colombiana', () => {
  assert.equal(cardName('Old West Steak House (Caobos)'), 'Old West Steak House')
  assert.equal(cardName('Rancho y Leña'), 'Rancho y Leña')
  assert.equal(cardName('La Panadería Pinar Del Río 👨‍🍳🥐'), 'La Panadería Pinar Del Río')
  assert.equal(cardInitials('Rancho y Leña'), 'RL')
  assert.equal(cardInitials('Old West Steak House (Caobos)'), 'OW')
  assert.equal(ratingLine({ rating: 4.6, reviews: 4107 }), '4,6 · 4.107 reseñas en Google Maps')
})

test('tarjeta: se dibuja cuadrada, con nota o sin ella y sin logo del negocio', async () => {
  const content = { business: 'Rancho y Leña', benefits: ['Tu carta a un clic', 'Cómo llegar', 'Reservas a toda hora'] }
  for (const googleMaps of [null, { rating: 4.6, reviews: 4107 }]) {
    const png = await renderCard({ ...content, googleMaps }, null)
    assert.equal(png.subarray(1, 4).toString(), 'PNG')
    assert.equal(png.readUInt32BE(16), CARD_SIZE)
    assert.equal(png.readUInt32BE(20), CARD_SIZE)
  }
})
