import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mixByShare, planSearches } from './rules.js'

test('mezcla la ciudad principal con las otras según la proporción, y cada búsqueda lleva su ciudad', () => {
  const plan = planSearches({
    terms: [{ term: 'cafeterías', category: 'Restaurante' }],
    zones: ['Los Caobos', 'La Riviera', 'El Centro'],
    city: 'Cúcuta',
    region: 'Norte de Santander',
    otherCities: ['Pasto, Nariño', 'Neiva, Huila', 'Tunja, Boyacá', 'Cúcuta, Norte de Santander', 'mal escrita'],
    homeShare: 0.3,
    random: () => 0,
    history: [],
    now: new Date('2026-11-17T12:00:00Z'),
  })
  assert.equal(plan.length, 7)
  const firstTen = plan.slice(0, 4).filter((search) => search.city === 'Cúcuta').length
  assert.ok(firstTen <= 2, 'la ciudad principal no se come las primeras búsquedas')
  assert.ok(plan.some((search) => search.area === 'Pasto, Nariño' && search.city === 'Pasto'))
  assert.equal(plan.filter((search) => search.city === 'Cúcuta').length, 4)
})

test('mixByShare respeta la proporción y sigue con la otra lista cuando una se acaba', () => {
  assert.deepEqual(mixByShare(['a', 'b'], ['1', '2', '3', '4', '5', '6'], 0.25), ['1', 'a', '2', '3', '4', 'b', '5', '6'])
  assert.deepEqual(mixByShare(['a', 'b'], [], 0.3), ['a', 'b'])
})
