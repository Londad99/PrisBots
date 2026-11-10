import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open, useDatabase } from '../db/database.js'
import { createDraft, updateDraft, type DraftStatus } from '../db/drafts.js'
import { saveLeadState, type LeadStage } from '../db/leadState.js'
import { proposalProgress } from './proposalProgress.js'

const LEAD = 7
const REPLIED_AT = '2026-01-01T00:00:00.000Z'
const interested = { classification: 'INTERESADO' as const, receivedAt: REPLIED_AT }

function withStage(stage: LeadStage): void {
  saveLeadState({
    leadId: LEAD, businessName: 'Kaffe', stage, channel: 'WHATSAPP', dossierHash: 'x', valueScore: null, valueReason: null,
    likelyPackage: null, responseScore: null, responseReason: null, priorityScore: null, scoredAt: null, updatedAt: REPLIED_AT,
  })
}

function replyDraft(status: DraftStatus): void {
  const draft = createDraft(LEAD, 'Kaffe', 'WHATSAPP', '+57 300', { touch: 0, parentId: null, kind: 'RESPUESTA' })
  updateDraft({ ...draft, status })
}

test('solo «Le interesa» y «Pregunta» llevan propuesta', () => {
  useDatabase(open(':memory:'))
  withStage('POR_RESPONDER')
  assert.equal(proposalProgress({ leadId: LEAD }, null), null)
  assert.equal(proposalProgress({ leadId: LEAD }, { classification: 'NO_INTERESADO', receivedAt: REPLIED_AT }), null)
  assert.equal(proposalProgress({ leadId: LEAD }, interested)?.step, 'PREPARANDO')
})

test('sigue el borrador de respuesta: en curso, lista y enviada', () => {
  useDatabase(open(':memory:'))
  withStage('POR_RESPONDER')
  replyDraft('EN_CURSO')
  assert.equal(proposalProgress({ leadId: LEAD }, interested)?.step, 'PREPARANDO')
  replyDraft('APROBADO')
  assert.equal(proposalProgress({ leadId: LEAD }, interested)?.step, 'LISTA')
  replyDraft('ENVIADO')
  assert.equal(proposalProgress({ leadId: LEAD }, interested)?.step, 'ENVIADA')
})

test('aplazada: se reintenta si sigue en cola; si no, hay que revisarla', () => {
  useDatabase(open(':memory:'))
  withStage('POR_RESPONDER')
  replyDraft('APLAZADO')
  assert.equal(proposalProgress({ leadId: LEAD }, interested)?.step, 'PREPARANDO')
  withStage('EN_ESPERA')
  assert.equal(proposalProgress({ leadId: LEAD }, interested)?.step, 'REVISAR')
})

test('una respuesta anterior a lo que anotó no cuenta', () => {
  useDatabase(open(':memory:'))
  withStage('EN_ESPERA')
  replyDraft('APROBADO')
  assert.equal(proposalProgress({ leadId: LEAD }, { ...interested, receivedAt: '2999-01-01T00:00:00.000Z' }), null)
})

test('lista pero retenida por la revisión final: no se le dice «lista»', () => {
  useDatabase(open(':memory:'))
  withStage('EN_ESPERA')
  const draft = createDraft(LEAD, 'Kaffe', 'WHATSAPP', '+57 300', { touch: 0, parentId: null, kind: 'RESPUESTA' })
  updateDraft({ ...draft, status: 'APROBADO', body: 'uno dos tres cuatro cinco seis siete ocho nueve diez' })
  const gate = { ownDomain: 'prismond.com', guideShingles: new Set(['uno dos tres cuatro cinco seis siete ocho nueve diez']) }
  assert.equal(proposalProgress({ leadId: LEAD }, interested, gate)?.step, 'REVISAR')
  assert.equal(proposalProgress({ leadId: LEAD }, interested, { ...gate, guideShingles: new Set() })?.step, 'LISTA')
})
