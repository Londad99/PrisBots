import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ResearchDraft } from '../agents/researchAnalyst.js'
import type { CrmLead } from '../crm/types.js'
import { open, useDatabase } from '../db/database.js'
import { decidedLeadIds, listProspectLeads, saveProspectLead } from '../db/prospectLeads.js'
import type { ServicePackage } from '../packages/packages.js'
import type { WebsiteAnalysis } from './crmInvestigation.js'
import { chainOf, contactFieldsToApply, namesBusiness, ruleVerdict } from './filter.js'
import { analysisSection, codeChecks, toResearchRequest } from './research.js'

const lead = (changes: Partial<CrmLead> = {}): CrmLead => ({
  id: 40, businessName: "Durania's Coffee", category: { id: 1, name: 'Restaurante' }, countryCode: 'CO', city: 'Cúcuta',
  status: 'NUEVO', statusChangedAt: '2026-10-19T00:00:00Z', priority: null, owner: { id: 5, name: 'botCRM' },
  address: 'Calle 10', website: 'https://instagram.com/duraniascoffee', instagram: null, facebook: null, tiktok: null,
  linkedin: null, email: null, phone: '+57 300 1234567', whatsapp: null, contactName: null, contactPosition: null,
  description: null, notes: null, ...changes,
})

const analysis = (changes: Partial<WebsiteAnalysis> = {}): WebsiteAnalysis => ({
  requestedUrl: 'https://instagram.com/duraniascoffee', linkKind: 'RED_SOCIAL', finalUrl: null, reachable: false, https: null,
  responsive: null, pageTitle: null, platform: null, performanceScore: null, seoScore: null, copyrightYear: null,
  found: { email: null, phone: null, whatsapp: null, instagram: 'https://instagram.com/duraniascoffee', facebook: null, tiktok: null, linkedin: null, bySearch: false },
  findings: [{ code: 'SOLO_REDES', severity: 'ALTA', message: 'Solo vende por redes sociales.' }],
  opportunityLevel: 'ALTO', ...changes,
})

const packages = [{ id: 'presencia-digital' }, { id: 'ventas-en-linea' }] as ServicePackage[]

const draft = (changes: Partial<ResearchDraft> = {}): ResearchDraft => ({
  tieneWeb: false, fortalezasWeb: null, debilidadesWeb: null, canales: ['PEDIDOS', 'PEDIDOS'], notasCanales: '• Pedidos: por el rubro.',
  problemas: '• Sin web propia, cuesta encontrarlo cuando lo buscan en Google.', oportunidades: '• Más clientes que lo encuentran.',
  solucion: '• Presencia Digital.', observaciones: null, nivel: 'ALTO', paquete: 'presencia-digital', dudoso: false,
  motivoDuda: null, ...changes,
})

test('reconoce cadenas palabra por palabra, sin confundir nombres parecidos', () => {
  assert.equal(chainOf('Juan Valdez - Diagonal Santander (La Gran Via)'), 'juan valdez')
  assert.equal(chainOf('Tostao Café y Pan'), 'tostao')
  assert.equal(chainOf('Café Oma Centro'), 'oma')
  assert.equal(chainOf('Paloma Café'), null)
  assert.equal(chainOf('Arandela'), null)
})

test('las reglas descartan cadenas, webs en buen estado y negocios sin ningún contacto', () => {
  assert.deepEqual(ruleVerdict(lead({ businessName: 'Tostao Café y Pan' }), analysis()).decision, 'DESCARTAR')
  const goodWeb = analysis({ linkKind: 'WEB_PROPIA', reachable: true, opportunityLevel: 'BAJO' })
  assert.deepEqual(ruleVerdict(lead(), goodWeb), { decision: 'DESCARTAR', reason: 'YA_TIENE_BUENA_WEB', note: 'Tiene web propia en buen estado: el análisis no encontró problemas importantes.' })
  const noContact = analysis({ found: { ...analysis().found, instagram: null } })
  assert.equal((ruleVerdict(lead({ phone: null, website: null }), noContact) as { reason?: string }).reason, 'SIN_DATOS_DE_CONTACTO')
  assert.deepEqual(ruleVerdict(lead(), analysis()), { decision: 'SEGUIR' })
})

test('copia lo encontrado sin pisar la ficha, y de la búsqueda solo lo que lleva el nombre del negocio', () => {
  assert.deepEqual(contactFieldsToApply(lead(), analysis()), ['INSTAGRAM'])
  assert.deepEqual(contactFieldsToApply(lead({ instagram: '@duraniascoffee' }), analysis()), [])
  const searched = analysis({
    found: { ...analysis().found, instagram: 'https://www.instagram.com/otracuenta', facebook: 'https://www.facebook.com/DuraniasCoffeeCucuta', email: 'pedidos@gmail.com', bySearch: true },
  })
  assert.deepEqual(contactFieldsToApply(lead(), searched), ['FACEBOOK'])
  assert.equal(namesBusiness('https://www.instagram.com/vento.co', 'Vento Café'), true)
  assert.equal(namesBusiness('https://www.instagram.com/cafeteria.cucuta', 'Vento Café'), false)
})

test('la ficha para la IA dice qué es el enlace y lo que encontró el CRM', () => {
  const section = analysisSection(analysis())
  assert.match(section, /es su perfil en redes sociales, no una web propia/)
  assert.match(section, /Solo vende por redes sociales/)
  assert.match(section, /Nivel de oportunidad que calculó el CRM: ALTO/)
  assert.match(analysisSection(analysis({ requestedUrl: null, linkKind: null })), /no tiene ningún enlace/)
})

test('los controles del código señalan enlaces inventados, web inexistente y paquetes que no existen', () => {
  const ficha = analysisSection(analysis())
  assert.deepEqual(codeChecks(draft(), ficha, analysis(), packages), [])
  const bad = draft({ tieneWeb: true, debilidadesWeb: '• Lenta', problemas: '• Ver www.inventada.com', paquete: 'web-premium' })
  const problems = codeChecks(bad, ficha, analysis(), packages)
  assert.ok(problems.some((problem) => problem.includes('inventada.com')))
  assert.ok(problems.some((problem) => problem.includes('«tieneWeb» debe ser false')))
  assert.ok(problems.some((problem) => problem.includes('fortalezasWeb y debilidadesWeb')))
  assert.ok(problems.some((problem) => problem.includes('web-premium')))
  const exaggerated = draft({ problemas: '• No aparece en Google y vende solo por Instagram.' })
  const wording = codeChecks(exaggerated, ficha, analysis(), packages)
  assert.ok(wording.some((problem) => problem.includes('Google Maps')))
  assert.ok(wording.some((problem) => problem.includes('«solo»')))
})

test('la investigación para el CRM toma la web del análisis, no de la IA, y deja constancia del bot', () => {
  const request = toResearchRequest(draft({ tieneWeb: true, debilidadesWeb: '• algo' }), analysis())
  assert.equal(request.hasWebsite, false)
  assert.equal(request.websiteWeaknesses, null)
  assert.deepEqual(request.orderChannels, ['PEDIDOS'])
  assert.match(request.observations ?? '', /bot prospector/)
  const own = analysis({ linkKind: 'WEB_PROPIA', requestedUrl: 'http://cafe.co', finalUrl: 'https://cafe.co/' })
  assert.equal(toResearchRequest(draft(), own).websiteUrl, 'https://cafe.co/')
})

test('los decididos no se vuelven a procesar, salvo los que fallaron por error', () => {
  useDatabase(open(':memory:'))
  saveProspectLead({ leadId: 1, business: 'A', outcome: 'LISTO', reason: 'ok', level: 'ALTO', detail: [] })
  saveProspectLead({ leadId: 2, business: 'B', outcome: 'DUDOSO', reason: 'no se sabe', level: null, detail: ['paso'] })
  saveProspectLead({ leadId: 3, business: 'C', outcome: 'ERROR', reason: 'red', level: null, detail: [] })
  assert.deepEqual([...decidedLeadIds()].sort(), [1, 2])
  assert.deepEqual(listProspectLeads(['DUDOSO']).map((item) => item.detail), [['paso']])
  saveProspectLead({ leadId: 2, business: 'B', outcome: 'DESCARTADO', reason: 'a mano', level: null, detail: [] })
  assert.equal(listProspectLeads(['DUDOSO']).length, 0)
})
