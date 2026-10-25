import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { open, useDatabase } from '../db/database.js'
import { getLeadState, saveLeadState, type LeadState } from '../db/leadState.js'
import { buildDossier } from '../intake/dossier.js'
import type { CrmLead } from '../crm/types.js'
import { PackageError, parsePackage } from '../packages/packages.js'
import {
  chooseChannel,
  colombianMobile,
  emailQuotaForWeek,
  needsScoring,
  priorityScore,
  selectForToday,
} from './rules.js'

const baseLead: CrmLead = {
  id: 1, businessName: 'Café', category: { id: 1, name: 'Cafetería' }, countryCode: 'CO', city: 'Cúcuta',
  status: 'LISTO_PARA_CONTACTAR', statusChangedAt: '2026-10-10T00:00:00Z', priority: 'MEDIA', owner: null,
  address: null, website: null, instagram: null, facebook: null, tiktok: null, linkedin: null, email: null,
  phone: null, whatsapp: null, contactName: null, contactPosition: null, description: null, notes: null,
}
const dossier = (overrides: Partial<CrmLead>) => buildDossier({ ...baseLead, ...overrides }, null)

function state(leadId: number, channel: LeadState['channel'], priority: number | null): LeadState {
  return {
    leadId, businessName: `Negocio ${leadId}`, stage: 'PUNTUADO', channel, dossierHash: 'h', valueScore: 50,
    valueReason: null, likelyPackage: null, responseScore: 50, responseReason: null, priorityScore: priority,
    scoredAt: '2026-10-10T00:00:00Z', updatedAt: '2026-10-10T00:00:00Z',
  }
}

test('reconoce móviles colombianos con o sin prefijo', () => {
  assert.equal(colombianMobile('+57 300 123 4567'), '573001234567')
  assert.equal(colombianMobile('3001234567'), '573001234567')
  assert.equal(colombianMobile('607 5712345'), null)
  assert.equal(colombianMobile(null), null)
})

test('elige el canal: correo, luego WhatsApp, Instagram de último y nunca la línea de pedidos', () => {
  const boutique = { businessName: 'Moda Alba', category: { id: 2, name: 'Tienda de ropa' } }
  assert.equal(chooseChannel(dossier({ email: 'cafe@cafe.co', phone: '3001234567' })), 'EMAIL')
  assert.equal(chooseChannel(dossier({ ...boutique, phone: '+57 300 123 4567', instagram: '@alba' })), 'WHATSAPP')
  assert.equal(chooseChannel(dossier({ ...boutique, phone: '6075712345', instagram: '@alba' })), 'INSTAGRAM')
  assert.equal(chooseChannel(dossier({ ...boutique, phone: '6075712345' })), 'NONE')
  // Un negocio de comida recibe los pedidos por WhatsApp: se va a Instagram o a ninguno.
  assert.equal(chooseChannel(dossier({ phone: '+57 300 123 4567', instagram: '@cafe' })), 'INSTAGRAM')
  assert.equal(chooseChannel(dossier({ phone: '+57 300 123 4567' })), 'NONE')
  // Fuera de la comida, si la ficha dice que los pedidos llegan por WhatsApp o por Instagram, tampoco.
  assert.equal(chooseChannel(dossier({ ...boutique, phone: '3001234567', description: 'Pedidos y domicilios por WhatsApp.' })), 'NONE')
  assert.equal(chooseChannel(dossier({ ...boutique, instagram: '@alba', description: 'Haz tu pedido por Instagram.' })), 'NONE')
})

test('pondera la prioridad con el peso de respuesta', () => {
  assert.equal(priorityScore(40, 90, 60), 70)
  assert.equal(priorityScore(40, 90, 0), 40)
  assert.equal(priorityScore(40, 90, 150), 90)
})

test('vuelve a puntuar si cambió la ficha o pasaron 7 días', () => {
  const now = new Date('2026-10-15T00:00:00Z')
  assert.equal(needsScoring(null, 'h', now), true)
  assert.equal(needsScoring(state(1, 'EMAIL', 50), 'h', now), false)
  assert.equal(needsScoring(state(1, 'EMAIL', 50), 'otra', now), true)
  assert.equal(needsScoring(state(1, 'EMAIL', 50), 'h', new Date('2026-10-17T00:00:00Z')), true)
})

test('el cupo de correo sigue el calendario y se queda en el último escalón', () => {
  assert.equal(emailQuotaForWeek([10, 20, 35, 50], 0), 10)
  assert.equal(emailQuotaForWeek([10, 20, 35, 50], 9), 50)
  assert.equal(emailQuotaForWeek([], 0), 0)
})

test('selecciona por prioridad dentro de cada cupo y deja el resto en espera', () => {
  const selection = selectForToday(
    [state(1, 'EMAIL', 80), state(2, 'EMAIL', 90), state(3, 'WHATSAPP', 60), state(4, 'INSTAGRAM', 70), state(5, 'NONE', 99)],
    { email: 1, assisted: 1 },
  )
  assert.deepEqual([...selection.entries()].sort(), [
    [1, 'EN_ESPERA'], [2, 'SELECCIONADO'], [3, 'EN_ESPERA'], [4, 'SELECCIONADO'],
  ])
})

test('lee los paquetes reales y rechaza una cabecera inválida', async () => {
  const dir = fileURLToPath(new URL('../../../paquetes/', import.meta.url))
  const files = (await readdir(dir)).filter((file) => file.endsWith('.md'))
  assert.ok(files.length >= 2)
  for (const file of files) {
    const pack = parsePackage(file, await readFile(`${dir}${file}`, 'utf8'))
    assert.ok(pack.idealFor.length > 0 && pack.body.includes('Incluye'))
  }
  assert.throws(() => parsePackage('malo.md', '---\nid: Malo Id\n---\ntexto'), PackageError)
  assert.throws(() => parsePackage('sin-cabecera.md', 'texto'), PackageError)
})

test('guarda y actualiza el estado de un negocio en SQLite', () => {
  useDatabase(open(':memory:'))
  saveLeadState(state(7, 'WHATSAPP', 55))
  saveLeadState({ ...state(7, 'WHATSAPP', 55), stage: 'SELECCIONADO' })
  assert.equal(getLeadState(7)?.stage, 'SELECCIONADO')
  assert.equal(getLeadState(8), null)
})
