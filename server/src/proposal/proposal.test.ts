import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Strategy } from '../agents/strategist.js'
import type { MarketFact } from '../content/content.js'
import { bulletsUnder, type ServicePackage } from '../packages/packages.js'
import { buildProposal, initials, priceText } from './content.js'
import { renderProposalImage } from './image.js'
import { logoCandidates, parseDataUrl } from './logos.js'
import { renderProposalPdf } from './pdf.js'

const servicePackage: ServicePackage = {
  id: 'presencia-digital',
  name: 'Presencia Digital',
  prospect: true,
  kind: 'paquete',
  order: 1,
  setupPriceCop: null,
  monthlyPriceCop: null,
  monthlyPriceMaxCop: null,
  priceNote: null,
  offer: null,
  options: [],
  extras: [],
  idealFor: [],
  notRecommendedIf: [],
  body: '',
  clientItems: ['Tu propia página web', 'Tu perfil en Google Maps', 'Tus redes al día', 'Un informe mensual', 'Sobra'],
  benefits: ['Que te encuentren en Google', 'Más clientes en tu local', 'Imagen profesional', 'Sobra'],
  niche: null,
  specialPrice: null,
}
const strategy: Strategy = {
  packageId: 'presencia-digital',
  angleId: 'vitrina',
  angle: 'Sin web',
  observations: ['No tiene página web', 'Tiene 120 reseñas en Google', 'Publica poco en Instagram'],
  benefit: 'Que lo encuentren',
  marketFactId: null,
  reasoning: '',
}
const fact: MarketFact = {
  id: 'busquedas-locales',
  dato: 'Un dato largo de mercado con su cifra completa.',
  corto: 'El dato corto con su cifra.',
  fuente: 'Google',
  url: 'https://example.com',
  paquetes: ['presencia-digital'],
}
const input = { business: 'Panadería La Espiga', strategy, servicePackage, fact, website: 'prismond.com', whatsapp: '+57 300 000 0000' }

test('el refresco no lleva precio y la respuesta sí', () => {
  assert.equal(buildProposal({ ...input, variant: 'REFRESCO' }).price, null)
  assert.equal(buildProposal({ ...input, variant: 'RESPUESTA' }).price, 'La inversión se define contigo en la consulta inicial gratis.')
})

test('recorta las listas y cita la versión corta del dato', () => {
  const content = buildProposal({ ...input, variant: 'REFRESCO' })
  assert.equal(content.observations.length, 2)
  assert.equal(content.clientItems.length, 5)
  assert.equal(content.benefits.length, 3)
  assert.deepEqual(content.fact, { text: 'El dato corto con su cifra.', source: 'Google' })
  assert.deepEqual(content.contact, ['prismond.com', 'WhatsApp +57 300 000 0000'])
})

test('sin beneficios en el paquete usa el del estratega; sin WhatsApp solo la web', () => {
  const content = buildProposal({ ...input, servicePackage: { ...servicePackage, benefits: [] }, whatsapp: null, variant: 'REFRESCO' })
  assert.deepEqual(content.benefits, ['Que lo encuentren'])
  assert.deepEqual(content.contact, ['prismond.com'])
})

test('el precio se formatea en pesos colombianos', () => {
  const text = priceText({ ...servicePackage, setupPriceCop: 1_500_000, monthlyPriceCop: 300_000 })
  assert.match(text, /^Implementación: .*1\.500\.000 · Mensualidad: .*300\.000$/)
  assert.doesNotMatch(priceText({ ...servicePackage, monthlyPriceCop: 300_000 }), /Implementación/)
  assert.match(priceText({ ...servicePackage, setupPriceCop: 1_500_000 }), /^Pago único: .*1\.500\.000$/)
})

test('con formas de pago, la propuesta las muestra todas para que el cliente elija', () => {
  const options = [
    { name: 'Pago único', setupPriceCop: 1_500_000, monthlyPriceCop: null, minMonths: null, detail: 'x' },
    { name: 'Mensualidad', setupPriceCop: null, monthlyPriceCop: 130_000, minMonths: 12, detail: 'x' },
  ]
  assert.equal(priceText({ ...servicePackage, setupPriceCop: 1_500_000, options }), 'Pago único: $1.500.000 · o Mensualidad: $130.000 al mes (mínimo 12 meses)')
})

test('con precio especial, el normal sale tachado al lado y la oferta no sale', () => {
  const options = [
    { name: 'Pago único', setupPriceCop: 1_500_000, monthlyPriceCop: null, minMonths: null, detail: 'x' },
    { name: 'Mensualidad', setupPriceCop: null, monthlyPriceCop: 130_000, minMonths: 12, detail: 'x' },
  ]
  const special = {
    ...servicePackage, setupPriceCop: 1_500_000, options, offer: 'Con 3 meses de redes: $1.550.000.',
    specialPrice: { note: 'Precio especial para los primeros clientes', byOption: { 'Pago único': 1_200_000, Mensualidad: 110_000 } },
  }
  const proposal = buildProposal({ ...input, servicePackage: special, variant: 'RESPUESTA' })
  assert.deepEqual(proposal.priceLines, [
    { label: 'Pago único', was: '$1.500.000', now: '$1.200.000', suffix: '' },
    { label: 'Mensualidad', was: '$130.000', now: '$110.000', suffix: ' al mes (mínimo 12 meses)' },
  ])
  assert.equal(proposal.specialNote, 'Precio especial para los primeros clientes')
  assert.equal(proposal.offer, null)
  assert.equal(proposal.price, 'Pago único: $1.200.000 (antes $1.500.000) · o Mensualidad: $110.000 al mes (mínimo 12 meses) (antes $130.000)')
  // En el refresco no hay precio de ningún tipo.
  assert.equal(buildProposal({ ...input, servicePackage: special, variant: 'REFRESCO' }).priceLines, null)
})

test('la oferta del paquete solo sale junto al precio', () => {
  const withOffer = { ...servicePackage, setupPriceCop: 1_500_000, offer: 'Con 3 meses de redes por adelantado: $1.550.000.' }
  assert.equal(buildProposal({ ...input, servicePackage: withOffer, variant: 'RESPUESTA' }).offer, withOffer.offer)
  assert.equal(buildProposal({ ...input, servicePackage: withOffer, variant: 'REFRESCO' }).offer, null)
})

test('iniciales del negocio para el espacio del logo', () => {
  assert.equal(initials('Panadería La Espiga'), 'PL')
  assert.equal(initials('  ¡ - ! '), '?')
  assert.equal(initials('Ñapa'), 'Ñ')
})

test('lee las viñetas bajo un título del paquete', () => {
  const markdown = '## Qué recibes\r\n- Uno\r\n- Dos\r\n\r\n## Beneficios\n- Tres\n'
  assert.deepEqual(bulletsUnder(markdown, 'Qué recibes'), ['Uno', 'Dos'])
  assert.deepEqual(bulletsUnder(markdown, 'beneficios'), ['Tres'])
  assert.deepEqual(bulletsUnder(markdown, 'No existe'), [])
})

test('candidatos a logo en orden: icono grande, icono PNG, imagen de portada', () => {
  const html = `
    <meta property="og:image" content="https://cdn.example.com/portada.jpg">
    <link rel="icon" href="/favicon.ico">
    <link rel="icon" type="image/png" sizes="192x192" href="/icono-192.png">
    <link rel="apple-touch-icon" href="/apple.png">
    <link rel="stylesheet" href="/estilos.css">`
  assert.deepEqual(logoCandidates(html, 'https://negocio.com/inicio'), [
    'https://negocio.com/apple.png',
    'https://negocio.com/icono-192.png',
    'https://cdn.example.com/portada.jpg',
  ])
  assert.deepEqual(logoCandidates('<p>Sin iconos</p>', 'https://negocio.com'), [])
})

test('solo acepta logos PNG o JPG en data URL', () => {
  const png = parseDataUrl(`data:image/png;base64,${Buffer.from('logo').toString('base64')}`)
  assert.equal(png?.contentType, 'image/png')
  assert.equal(png?.data.toString(), 'logo')
  assert.equal(parseDataUrl('data:image/svg+xml;base64,PHN2Zz4='), null)
  assert.equal(parseDataUrl('data:image/png;base64,'), null)
  assert.equal(parseDataUrl(`data:image/png;base64,${Buffer.alloc(2 * 1024 * 1024 + 1).toString('base64')}`), null)
})

test('genera la imagen PNG y un PDF de una sola página', async () => {
  const content = buildProposal({ ...input, variant: 'RESPUESTA' })
  const png = await renderProposalImage(content, null)
  assert.equal(png.subarray(1, 4).toString(), 'PNG')
  const pdf = await renderProposalPdf(content, null, '17 de octubre de 2026')
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF')
  assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g)?.length, 1)
})
