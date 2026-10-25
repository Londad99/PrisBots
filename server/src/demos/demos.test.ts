import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Resvg } from '@resvg/resvg-js'
import { guideFor, knownFacts } from '../consultation/consultation.js'
import { loadConsultationGuide } from '../content/content.js'
import { buildDossier } from '../intake/dossier.js'
import type { CrmLead } from '../crm/types.js'
import { demoBrief, demoSlug } from './brief.js'
import { markInterrupted } from './demoJob.js'
import { brandColors, decodePng } from './logoColors.js'

const lead: CrmLead = {
  id: 70, businessName: 'Rancho y Leña', category: { id: 1, name: 'Restaurante' }, countryCode: 'CO', city: 'Cúcuta',
  status: 'LISTO_PARA_CONTACTAR', statusChangedAt: '2026-10-20T00:00:00Z', priority: 'MEDIA', owner: null,
  address: 'Av. 0 #12-34', website: null, instagram: 'https://www.instagram.com/ranchoylena/', facebook: null, tiktok: null, linkedin: null,
  email: null, phone: null, whatsapp: null, contactName: null, contactPosition: null, description: null,
  notes: 'Importado de Google Maps.\nValoración: 4.6 (4107 reseñas).',
}

test('consulta: la guía trae lo común y solo las secciones de su paquete', async () => {
  const guide = guideFor(await loadConsultationGuide(), 'Paquete Presencia Digital')
  assert.match(guide, /## Preguntas para todos/)
  assert.match(guide, /## Preguntas — Presencia Digital/)
  assert.doesNotMatch(guide, /Tienda en Línea\n/)
  assert.doesNotMatch(guide, /Las secciones que terminan/)
  const store = guideFor(await loadConsultationGuide(), 'Paquete Tienda en Línea')
  assert.match(store, /## Lo que necesitamos — Tienda en Línea/)
  assert.doesNotMatch(store, /## Preguntas — Presencia Digital/)
})

test('consulta: lo que ya sabemos sale de su ficha, a la colombiana', () => {
  const facts = knownFacts(buildDossier(lead, null), false)
  assert.ok(facts.includes('Google Maps: 4,6 estrellas con 4.107 reseñas'))
  assert.ok(facts.includes('Sin web propia'))
  assert.ok(facts.includes('Instagram: @ranchoylena'))
  assert.ok(facts.includes('Falta su logo'))
})

test('demo: carpeta con nombre limpio y un brief con sus datos, sus colores y lo que no se inventa', () => {
  assert.equal(demoSlug('Casa Tinto Galería-Café'), 'demo-casa-tinto-galeria-cafe')
  assert.equal(demoSlug('👨‍🍳🥐'), 'demo-negocio')
  const brief = demoBrief({ dossier: buildDossier(lead, null), colors: ['#8b2e16', '#d9a441'], logoFile: 'public/logo-cliente.png', preset: 'restaurante' })
  assert.match(brief, /Nombre: Rancho y Leña/)
  assert.match(brief, /Google Maps: 4\.6 estrellas con 4107 reseñas/)
  assert.match(brief, /`#8b2e16` → `--color-brand`/)
  assert.match(brief, /public\/logo-cliente\.png/)
  assert.match(brief, /No inventes/)
  assert.match(brief, /No hagas commits ni push/)
})

test('demo: si PrisBots se reinicia a mitad de una demo, queda como interrumpida', () => {
  const base = { leadId: 6, business: 'Tokyo Cafe', dir: 'x', startedAt: '2026-10-25T07:00:00Z', finishedAt: null, error: null }
  const [running, ready] = markInterrupted([{ ...base, id: 'a', status: 'OPENCODE' }, { ...base, id: 'b', status: 'LISTA' }])
  assert.equal(running?.status, 'ERROR')
  assert.match(running?.error ?? '', /reinició/)
  assert.equal(ready?.status, 'LISTA')
})

test('demo: los colores de marca salen del logo e ignoran el fondo blanco', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#ffffff"/><circle cx="60" cy="60" r="50" fill="#8b2e16"/><rect x="40" y="40" width="40" height="40" fill="#d9a441"/></svg>'
  const png = new Resvg(svg).render().asPng()
  assert.ok(decodePng(png))
  const colors = brandColors(png)
  assert.equal(colors.length, 2)
  assert.equal(colors[0], '#8b2e16')
  assert.equal(colors[1], '#d9a441')
  assert.deepEqual(brandColors(Buffer.from('no es una imagen')), [])
  // Un solo color con letras blancas: el borde suavizado (verde con blanco) no cuenta como segundo color.
  const oneColor = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#fff"/><circle cx="100" cy="100" r="80" fill="#2e7d32"/><text x="58" y="122" font-size="60" fill="#fff">JS</text></svg>'
  assert.deepEqual(brandColors(new Resvg(oneColor).render().asPng()), ['#2e7d32'])
})
