import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open, useDatabase } from '../db/database.js'
import { importedToday, logProspectSearch, recentProspectSearches } from '../db/prospectLog.js'
import { categoryKey } from './crmPlaces.js'
import { allowanceFor, areaFor, nicheAllowanceFor, pickPlaces, planSearches, searchKey, type AllowanceInput } from './rules.js'

const terms = [
  { term: 'cafeterías', category: 'Restaurante' },
  { term: 'panaderías', category: 'Restaurante' },
]
const base = { terms, zones: ['Los Caobos', 'Centro'], city: 'Cúcuta', region: 'Norte de Santander', history: [], now: new Date('2026-10-20T15:00:00Z') }

test('la zona siempre lleva la ciudad y el departamento', () => {
  assert.equal(areaFor('Los Caobos', 'Cúcuta', 'Norte de Santander'), 'Los Caobos, Cúcuta, Norte de Santander')
  assert.equal(areaFor(null, 'Cúcuta', 'Norte de Santander'), 'Cúcuta, Norte de Santander')
  assert.equal(areaFor('Centro', 'Cúcuta', ''), 'Centro, Cúcuta')
})

test('busca primero la ciudad entera y luego cada zona, alternando tipos de negocio', () => {
  const plan = planSearches(base)
  assert.deepEqual(plan.map((search) => `${search.term} @ ${search.area}`), [
    'cafeterías @ Cúcuta, Norte de Santander',
    'panaderías @ Cúcuta, Norte de Santander',
    'cafeterías @ Los Caobos, Cúcuta, Norte de Santander',
    'panaderías @ Los Caobos, Cúcuta, Norte de Santander',
    'cafeterías @ Centro, Cúcuta, Norte de Santander',
    'panaderías @ Centro, Cúcuta, Norte de Santander',
  ])
})

test('salta lo buscado en el último mes, aunque esté escrito distinto, y retoma lo viejo al final', () => {
  const history = [
    // Igual que «cafeterías» en la ciudad, con mayúsculas y sin tilde.
    { term: 'Cafeterias', area: 'cúcuta,  norte de santander', exhausted: false, lastSearchedAt: '2026-10-10T12:00:00Z' },
    // Buscada hace 45 días: vuelve a la cola, pero después de las nuevas.
    { term: 'panaderías', area: 'Centro, Cúcuta, Norte de Santander', exhausted: true, lastSearchedAt: '2026-09-05T12:00:00Z' },
  ]
  const plan = planSearches({ ...base, history }).map((search) => `${search.term} @ ${search.area}`)
  assert.ok(!plan.includes('cafeterías @ Cúcuta, Norte de Santander'))
  assert.equal(plan.at(-1), 'panaderías @ Centro, Cúcuta, Norte de Santander')
  assert.equal(searchKey('Cafeterías ', 'Cúcuta'), searchKey('cafeterias', 'cucuta'))
})

test('importa solo los negocios nuevos y abiertos, hasta el cupo', () => {
  const place = (placeId: string, changes: Partial<{ businessStatus: string | null; alreadyInCrm: boolean; dismissed: boolean }> = {}) => ({
    placeId, name: placeId, businessStatus: 'OPERATIONAL', alreadyInCrm: false, dismissed: false, ...changes,
  })
  const { toImport, skipped } = pickPlaces([
    place('a'), place('b', { alreadyInCrm: true }), place('c', { dismissed: true }),
    place('d', { businessStatus: 'CLOSED_PERMANENTLY' }), place('e', { businessStatus: null }), place('f'),
  ], 2)
  assert.deepEqual(toImport.map((p) => p.placeId), ['a', 'e'])
  assert.deepEqual(skipped.map((s) => s.reason), ['YA_EN_CRM', 'NO_INTERESA', 'CERRADO'])
})

test('no busca si ya hay suficientes negocios por investigar, si se llegó al máximo del día o se acaba la cuota', () => {
  const input: AllowanceInput = {
    dailyImports: 30, importedToday: 10, backlogTarget: 40, backlog: 25, searchesPerRun: 4,
    placesUsed: 100, placesLimit: 1000, placesEnabled: true,
  }
  assert.deepEqual(allowanceFor(input), { imports: 15, searches: 4, reason: null })
  assert.match(allowanceFor({ ...input, backlog: 40 }).reason ?? '', /sin investigar/)
  assert.match(allowanceFor({ ...input, importedToday: 30 }).reason ?? '', /máximo del día/)
  // Se guarda un margen de 50 para buscar a mano.
  assert.equal(allowanceFor({ ...input, placesUsed: 948 }).searches, 2)
  assert.match(allowanceFor({ ...input, placesUsed: 960 }).reason ?? '', /cuota/)
  assert.match(allowanceFor({ ...input, placesEnabled: false }).reason ?? '', /no está activado/)
})

test('cuenta lo importado en el día de Colombia y guarda el detalle de lo saltado', () => {
  useDatabase(open(':memory:'))
  // 20 de octubre, 23:30 en Colombia = 21 de octubre 04:30 UTC: sigue siendo el día 20.
  logProspectSearch({ term: 'cafeterías', area: 'Centro', page: 0, fromCache: false, results: 20, imported: 7, skipped: { YA_EN_CRM: 13 }, error: null }, new Date('2026-10-21T04:30:00Z'))
  logProspectSearch({ term: 'panaderías', area: 'Centro', page: 0, fromCache: true, results: 20, imported: 3, skipped: {}, error: null }, new Date('2026-10-20T14:00:00Z'))
  logProspectSearch({ term: 'heladerías', area: 'Centro', page: 0, fromCache: false, results: 20, imported: 5, skipped: {}, error: null }, new Date('2026-10-19T14:00:00Z'))
  assert.equal(importedToday(new Date('2026-10-20T22:00:00Z')), 10)
  assert.equal(importedToday(new Date('2026-10-20T22:00:00Z'), ['panaderías']), 3)
  assert.equal(importedToday(new Date('2026-10-20T22:00:00Z'), []), 0)
  assert.deepEqual(recentProspectSearches(1)[0]?.skipped, {})
  assert.equal(categoryKey(' Restaurante '), categoryKey('restaurante'))
})

test('el nicho de Labs busca aunque la reserva esté llena, hasta su cupo del día', () => {
  const input = {
    dailyImports: 30, importedToday: 10, backlogTarget: 40, backlog: 40, searchesPerRun: 4,
    placesUsed: 100, placesLimit: 1000, placesEnabled: true, nicheQuota: 10, nicheImportedToday: 4,
  }
  assert.match(allowanceFor(input).reason ?? '', /sin investigar/)
  assert.deepEqual(nicheAllowanceFor(input), { imports: 6, searches: 4, reason: null })
  assert.match(nicheAllowanceFor({ ...input, nicheImportedToday: 10 }).reason ?? '', /cupo del día/)
  // El máximo del día y la cuota de Places siguen mandando.
  assert.equal(nicheAllowanceFor({ ...input, importedToday: 28 }).imports, 2)
  assert.match(nicheAllowanceFor({ ...input, placesUsed: 960 }).reason ?? '', /cuota/)
})
