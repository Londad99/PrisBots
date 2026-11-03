import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyNicheState, nicheFor, parsePackage, PackageError } from '../packages/packages.js'
import { remainingNicheQuotas, selectForToday } from '../prioritization/rules.js'
import type { LeadState } from '../db/leadState.js'
import { labsVerdict, nicheLeadStage, nicheReport } from './labs.js'

const NICHE_FILE = `---
id: pedidos-panaderias
nombre: Pedidos para panaderías
# Comentario que se conserva.
precioImplementacionCOP: null
mensualidadCOP: 90000
prospectar: false
idealPara:
  - panaderías de barrio
nicho:
  categoria: Panadería
  busquedas:
    - panaderías
  estado: BORRADOR
---
## Incluye
- Pedidos de la noche anterior

## Primer mensaje del nicho
Pregunta si los pedidos del desayuno le llegan por WhatsApp.
`

test('nicho: se lee de la cabecera, con su guía y el cupo de 10 al día por defecto', () => {
  const pack = parsePackage('pedidos-panaderias.md', NICHE_FILE)
  assert.deepEqual(pack.niche, {
    category: 'Panadería', searchTerms: ['panaderías'], state: 'BORRADOR', dailyQuota: 10,
    guide: 'Pregunta si los pedidos del desayuno le llegan por WhatsApp.',
  })
  assert.equal(nicheFor('panaderia', [{ id: 'x', niche: pack.niche! }])?.id, 'x')
  assert.equal(nicheFor('Restaurante', [{ id: 'x', niche: pack.niche! }]), null)
})

test('nicho: cambiar la etapa conserva los comentarios, y un paquete normal no es nicho', () => {
  const next = applyNicheState('pedidos-panaderias.md', NICHE_FILE, 'PROBANDO')
  assert.match(next, /# Comentario que se conserva\./)
  assert.equal(parsePackage('pedidos-panaderias.md', next).niche?.state, 'PROBANDO')
  assert.throws(() => applyNicheState('otro.md', NICHE_FILE.replace(/nicho:[\s\S]*?---/, '---'), 'PROBANDO'), PackageError)
})

test('regla 100/150: 3 anticipos construyen, sin anticipos se descarta y con 1 o 2 se amplía', () => {
  assert.deepEqual(labsVerdict(40, 0), { verdict: 'SEGUIR', goal: 100 })
  assert.deepEqual(labsVerdict(60, 3), { verdict: 'CONSTRUIR', goal: 100 })
  assert.deepEqual(labsVerdict(100, 0), { verdict: 'DESCARTAR', goal: 100 })
  assert.deepEqual(labsVerdict(100, 2), { verdict: 'AMPLIAR', goal: 150 })
  assert.deepEqual(labsVerdict(149, 1), { verdict: 'AMPLIAR', goal: 150 })
  assert.deepEqual(labsVerdict(150, 2), { verdict: 'DESCARTAR', goal: 150 })
})

test('reporte del nicho: cuenta respuestas e interesados sin las automáticas', () => {
  const pack = { id: 'n', name: 'N', niche: { category: 'Panadería', searchTerms: ['p'], state: 'PROBANDO' as const, dailyQuota: 10, guide: '' } }
  const report = nicheReport(pack, [1, 2, 3], new Map([[1, ['PREGUNTA']], [2, ['AUTOMATICA']]]), [{ id: 'a', business: 'Pan', amountCop: null, date: '2026-11-02' }])
  assert.equal(report.contacted, 3)
  assert.equal(report.replied, 1)
  assert.equal(report.interested, 1)
  assert.equal(report.verdict, 'SEGUIR')
})

const lead = (leadId: number, channel: LeadState['channel'], likelyPackage: string, responseScore = 60): LeadState => ({
  leadId, businessName: `N${leadId}`, stage: 'PUNTUADO', channel, dossierHash: 'h', valueScore: 80, valueReason: null,
  likelyPackage, responseScore, responseReason: null, priorityScore: 100 - leadId, scoredAt: 'x', updatedAt: 'x',
})

test('cupo del nicho: aparte del general, sin el mínimo de respuesta, y el correo respeta el calentamiento', () => {
  const states = [
    lead(1, 'WHATSAPP', 'nicho', 10), lead(2, 'INSTAGRAM', 'nicho'), lead(3, 'WHATSAPP', 'nicho'),
    lead(4, 'EMAIL', 'nicho'), lead(5, 'WHATSAPP', 'presencia-digital'),
  ]
  const selection = selectForToday(states, { email: 0, assisted: 1 }, 40, { nicho: 2 })
  assert.deepEqual([...selection.entries()].sort(), [[1, 'SELECCIONADO'], [2, 'SELECCIONADO'], [3, 'EN_ESPERA'], [4, 'EN_ESPERA'], [5, 'SELECCIONADO']])
  assert.deepEqual(remainingNicheQuotas([{ id: 'nicho', dailyQuota: 10 }], [{ packageId: 'nicho' }, { packageId: 'otro' }]), { nicho: 9 })
})

test('cada negocio del nicho queda en la etapa más avanzada que tiene', () => {
  const base = { outcome: null, draftStatuses: [], replies: [] }
  assert.equal(nicheLeadStage(base), 'POR_INVESTIGAR')
  assert.equal(nicheLeadStage({ ...base, outcome: 'LISTO' }), 'POR_REDACTAR')
  assert.equal(nicheLeadStage({ ...base, outcome: 'DESCARTADO' }), 'DESCARTADO')
  assert.equal(nicheLeadStage({ ...base, outcome: 'DUDOSO' }), 'DUDOSO')
  assert.equal(nicheLeadStage({ ...base, outcome: 'LISTO', draftStatuses: ['APROBADO'] }), 'PARA_ENVIAR')
  assert.equal(nicheLeadStage({ ...base, outcome: 'LISTO', draftStatuses: ['APLAZADO'] }), 'APLAZADO')
  assert.equal(nicheLeadStage({ ...base, outcome: 'LISTO', draftStatuses: ['ENVIADO', 'EN_CURSO'] }), 'ENVIADO')
  // Una respuesta automática no cuenta como respuesta.
  assert.equal(nicheLeadStage({ ...base, draftStatuses: ['ENVIADO'], replies: ['AUTOMATICA'] }), 'ENVIADO')
  assert.equal(nicheLeadStage({ ...base, draftStatuses: ['ENVIADO'], replies: [null] }), 'RESPONDIO')
  assert.equal(nicheLeadStage({ ...base, draftStatuses: ['ENVIADO'], replies: [null, 'PREGUNTA'] }), 'INTERESADO')
})
