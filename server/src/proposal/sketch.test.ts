import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderGoogleView, searchQuery } from './googleView.js'
import { IMAGE_HEIGHT, IMAGE_WIDTH } from './image.js'
import { categoryLine, ratingLine, renderSketch, sketchInitials, sketchName, textOn } from './sketch.js'

test('boceto: el nombre como se dice al hablar, las iniciales sin conectores y la nota a la colombiana', () => {
  assert.equal(sketchName('Old West Steak House (Caobos)'), 'Old West Steak House')
  assert.equal(sketchName('La Panadería Pinar Del Río 👨‍🍳🥐'), 'La Panadería Pinar Del Río')
  assert.equal(sketchInitials('Rancho y Leña'), 'RL')
  assert.equal(sketchInitials('Old West Steak House (Caobos)'), 'OW')
  assert.equal(ratingLine({ rating: 4.6, reviews: 4107 }), '4,6 · 4.107 reseñas en Google')
  assert.equal(categoryLine({ category: 'Panadería', city: 'Cúcuta' }), 'Panadería · Cúcuta')
  assert.equal(categoryLine({ category: null, city: 'Cúcuta' }), 'Cúcuta')
})

test('boceto: sobre un color claro el texto va oscuro', () => {
  assert.equal(textOn('#fde047'), '#0f1330')
  assert.equal(textOn('#7c2d12'), '#ffffff')
})

test('Google: busca por rubro y ciudad, o por el nombre si faltan', () => {
  assert.equal(searchQuery({ business: 'Pan del Sol', category: 'Panadería', city: 'Cúcuta' }), 'panadería en Cúcuta')
  assert.equal(searchQuery({ business: 'Pan del Sol (Centro)', category: null, city: 'Cúcuta' }), 'pan del sol')
})

test('boceto e imagen de Google: se dibujan verticales, con nota o sin ella y sin logo', async () => {
  const content = { business: 'Rancho y Leña', category: 'Restaurante', city: 'Cúcuta', food: true, colors: ['#7c2d12'] }
  for (const googleMaps of [null, { rating: 4.6, reviews: 4107 }]) {
    for (const png of [await renderSketch({ ...content, googleMaps }, null), await renderGoogleView({ ...content, googleMaps })]) {
      assert.equal(png.subarray(1, 4).toString(), 'PNG')
      assert.equal(png.readUInt32BE(16), IMAGE_WIDTH)
      assert.equal(png.readUInt32BE(20), IMAGE_HEIGHT)
    }
  }
})
