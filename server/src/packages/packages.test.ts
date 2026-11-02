import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Hono } from 'hono'
import { CLIENT_HEADER, localOnly } from '../localOnly.js'
import { open, useDatabase } from '../db/database.js'
import { applyPackageChanges, loadAllPackages, loadPackages, PackageError, parsePackage, type PackageChanges } from './packages.js'
import { applyTermsChanges, parseTerms } from './terms.js'

const FILE = `---
id: plan-redes
nombre: Plan de redes
# Comentario que se tiene que conservar.
prospectar: false
precioImplementacionCOP: null
mensualidadCOP: 150000
idealPara:
  - negocios sin tiempo para publicar
---
## Incluye
- 2 publicaciones por semana
`

const changes: PackageChanges = {
  name: 'Plan mensual de redes',
  setupPriceCop: null,
  monthlyPriceCop: 180000,
  monthlyPriceMaxCop: null,
  priceNote: 'Básico',
  offer: null,
  options: [],
  extras: [],
  idealFor: ['negocios sin tiempo para publicar', 'clientes de Presencia Digital'],
  notRecommendedIf: [],
  body: '## Incluye\r\n- 3 publicaciones por semana',
}

test('editar un paquete cambia precio y textos, y conserva los comentarios', () => {
  const next = applyPackageChanges('plan-redes.md', FILE, changes)
  assert.match(next, /# Comentario que se tiene que conservar\./)
  assert.doesNotMatch(next, /ofertaPropuesta|opciones|extras/)
  const pack = parsePackage('plan-redes.md', next)
  assert.equal(pack.monthlyPriceCop, 180000)
  assert.equal(pack.name, 'Plan mensual de redes')
  assert.equal(pack.priceNote, 'Básico')
  assert.equal(pack.prospect, false)
  assert.deepEqual(pack.idealFor, ['negocios sin tiempo para publicar', 'clientes de Presencia Digital'])
  assert.equal(pack.body, '## Incluye\n- 3 publicaciones por semana')
})

test('no guarda un paquete que quedaría inválido', () => {
  assert.throws(() => applyPackageChanges('plan-redes.md', FILE, { ...changes, idealFor: [] }), PackageError)
  const withoutPrice = { name: 'Gratis', setupPriceCop: null, monthlyPriceCop: null, minMonths: null, detail: 'Nada' }
  assert.throws(() => applyPackageChanges('plan-redes.md', FILE, { ...changes, options: [withoutPrice] }), PackageError)
})

test('las opciones y los extras se guardan y se vuelven a leer', () => {
  const options = [
    { name: 'Básico', setupPriceCop: null, monthlyPriceCop: 200000, minMonths: null, detail: '4 publicaciones al mes' },
    { name: 'Mensualidad', setupPriceCop: null, monthlyPriceCop: 130000, minMonths: 12, detail: 'Sin pago inicial' },
  ]
  const extras = [{ name: 'Reel adicional', priceCop: 80000 }]
  const pack = parsePackage('plan-redes.md', applyPackageChanges('plan-redes.md', FILE, { ...changes, options, extras }))
  assert.deepEqual(pack.options, options)
  assert.deepEqual(pack.extras, extras)
})

test('los paquetes reales: Presencia Digital en dos formas de pago y el Plan de redes en tres niveles', async () => {
  const all = await loadAllPackages()
  const presence = all.find((pack) => pack.id === 'presencia-digital')
  const social = all.find((pack) => pack.id === 'plan-redes')
  assert.deepEqual(presence?.options.map((option) => [option.name, option.setupPriceCop, option.monthlyPriceCop, option.minMonths]), [
    ['Pago único', 1500000, null, null],
    ['Mensualidad', null, 130000, 12],
  ])
  assert.deepEqual(social?.options.map((option) => [option.name, option.monthlyPriceCop]), [['Básico', 200000], ['Activo', 350000], ['Pro', 550000]])
  assert.deepEqual(social?.extras.map((extra) => extra.priceCop), [40000, 80000])
})

test('los agentes solo ven los paquetes que se prospectan', async () => {
  const all = await loadAllPackages()
  const prospected = await loadPackages()
  assert.ok(all.length >= 6)
  assert.deepEqual(prospected.map((pack) => pack.id).sort(), ['presencia-digital', 'ventas-en-linea'])
  const orders = all.map((pack) => pack.order)
  assert.deepEqual(orders, orders.toSorted((a, b) => a - b))
})

test('modalidades y condiciones: se leen, se editan y se conserva el comentario', () => {
  const content = '# Comentario\nmodalidades:\n  - nombre: Express\n    queEs: Plataforma de terceros\n    condiciones: La más económica\ncondiciones:\n  - El cliente paga su alojamiento\n'
  assert.equal(parseTerms(content).modalities[0]?.name, 'Express')
  const next = applyTermsChanges(content, { modalities: [{ name: 'Propio', whatItIs: 'Código del cliente', conditions: 'La más costosa' }], conditions: ['Anticipo del 50 %'] })
  assert.match(next, /^# Comentario/)
  assert.deepEqual(parseTerms(next), { modalities: [{ name: 'Propio', whatItIs: 'Código del cliente', conditions: 'La más costosa' }], conditions: ['Anticipo del 50 %'] })
})

test('la operadora puede ver los paquetes, pero no editarlos', async () => {
  useDatabase(open(':memory:'))
  const app = new Hono().basePath('/api').use(localOnly).all('*', (c) => c.text('ok'))
  const fromTailscale = { host: '100.101.102.103:5180', [CLIENT_HEADER]: '100.90.1.2', 'content-type': 'application/json' }
  // Sin sesión pide el PIN; editar ni siquiera está entre lo suyo.
  assert.equal((await app.request('/api/packages', { headers: fromTailscale })).status, 401)
  assert.equal((await app.request('/api/packages/plan-redes', { method: 'PUT', headers: fromTailscale })).status, 403)
  assert.equal((await app.request('/api/packages/terms', { method: 'PUT', headers: fromTailscale })).status, 403)
})
