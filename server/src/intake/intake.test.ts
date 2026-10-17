import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decode } from '@toon-format/toon'
import type { CrmInteraction, CrmLead, CrmResearch } from '../crm/types.js'
import { toMarkdownDossier } from '../format/markdownDossier.js'
import { toToonBatch } from '../format/toonBatch.js'
import { classify } from './classify.js'
import { buildDossier, emailKind, normalizeEmail } from './dossier.js'

function lead(overrides: Partial<CrmLead> = {}): CrmLead {
  return {
    id: 412,
    businessName: '  Panadería La Espiga ',
    category: { id: 1, name: 'Panadería' },
    countryCode: 'co',
    city: 'Medellín',
    status: 'LISTO_PARA_CONTACTAR',
    statusChangedAt: '2026-10-10T15:00:00Z',
    priority: 'ALTA',
    owner: null,
    address: null,
    website: null,
    instagram: '@laespiga',
    facebook: '',
    tiktok: null,
    linkedin: null,
    email: ' Marta.Gomez@LaEspiga.co ',
    phone: '+57 300 000 0000',
    whatsapp: '+57 300 000 0000',
    contactName: 'Marta Gómez',
    contactPosition: 'Dueña',
    description: null,
    notes: null,
    ...overrides,
  }
}

const research: CrmResearch = {
  id: 9,
  leadId: 412,
  hasWebsite: false,
  websiteUrl: null,
  websiteStrengths: null,
  websiteWeaknesses: null,
  orderChannels: ['PEDIDOS', 'DELIVERY'],
  orderChannelNotes: 'Por WhatsApp',
  problems: 'Pierde pedidos en horas pico.',
  opportunities: 'Catálogo en línea.',
  suggestedSolution: null,
  observations: '   ',
  opportunityLevel: 'ALTO',
  researchedAt: '2026-10-09',
  researcher: { id: 3, name: 'Carlos Rojas' },
}

const emailInteraction: CrmInteraction = { id: 1, type: 'EMAIL', occurredAt: '2026-10-01T00:00:00Z', subject: null }

test('normaliza el correo y descarta los inválidos', () => {
  assert.equal(normalizeEmail(' Marta.Gomez@LaEspiga.co '), 'marta.gomez@laespiga.co')
  assert.equal(normalizeEmail('sin-arroba.com'), null)
  assert.equal(normalizeEmail('   '), null)
})

test('distingue buzones genéricos de personales', () => {
  assert.equal(emailKind('info@negocio.co'), 'GENERICO')
  assert.equal(emailKind('servicio.al-cliente@negocio.co'), 'GENERICO')
  assert.equal(emailKind('marta.gomez@negocio.co'), 'PERSONAL')
})

test('un negocio de Colombia con correo e investigación queda LISTO', () => {
  const dossier = buildDossier(lead(), research)
  assert.equal(dossier.businessName, 'Panadería La Espiga')
  assert.equal(dossier.countryCode, 'CO')
  assert.equal(dossier.research?.observations, null)
  assert.deepEqual(classify(dossier, 'x', []), { lane: 'LISTO', reasons: [] })
})

test('sin correo válido va a SIN_CORREO, con el motivo', () => {
  const noEmail = buildDossier(lead({ email: null }), research)
  assert.deepEqual(classify(noEmail, null, []), { lane: 'SIN_CORREO', reasons: ['Sin correo'] })
  const invalid = buildDossier(lead({ email: 'marta@' }), research)
  assert.equal(classify(invalid, 'marta@', []).reasons[0], 'Correo con formato inválido: marta@')
})

test('excluye fuera de Colombia, sin investigación o ya contactado', () => {
  assert.equal(classify(buildDossier(lead({ countryCode: 'PE' }), research), 'x', []).lane, 'EXCLUIDO')
  assert.deepEqual(classify(buildDossier(lead(), null), 'x', []).reasons, ['Sin investigación'])
  assert.deepEqual(classify(buildDossier(lead(), research), 'x', [emailInteraction]).reasons, ['Ya contactado por correo'])
})

test('la ficha Markdown omite lo vacío y no expone correo ni teléfonos', () => {
  const markdown = toMarkdownDossier(buildDossier(lead(), research))
  assert.match(markdown, /^## Panadería La Espiga \(#412\)/)
  assert.match(markdown, /- Recibe: pedidos, domicilios/)
  assert.match(markdown, /- Correo: personal/)
  assert.doesNotMatch(markdown, /laespiga\.co|300 000|Observaciones|Facebook/)
})

test('el lote TOON se puede leer de vuelta y no lleva correos', () => {
  const toon = toToonBatch([buildDossier(lead(), research), buildDossier(lead({ id: 7, email: 'info@b.co' }), null)])
  assert.match(toon, /^lote\[2\]\{/)
  assert.doesNotMatch(toon, /@/)
  const decoded = decode(toon) as { lote: Array<{ id: number; correo: string }> }
  assert.deepEqual(decoded.lote.map((row) => [row.id, row.correo]), [[412, 'personal'], [7, 'genérico']])
})
