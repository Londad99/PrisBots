import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open, useDatabase } from '../db/database.js'
import { createDraft, DRAFT_TEXT_VERSION, getDraft, retiredPendingCount, updateDraft, type DraftRecord } from '../db/drafts.js'
import { getLeadState, saveLeadState, type LeadStage } from '../db/leadState.js'
import { redraftDraft } from '../execution/markSent.js'
import { retireStaleDrafts, staleDrafts } from './staleDrafts.js'

function lead(leadId: number, stage: LeadStage): void {
  saveLeadState({
    leadId, businessName: `Negocio ${leadId}`, stage, channel: 'WHATSAPP', dossierHash: 'h', valueScore: 70,
    valueReason: null, likelyPackage: 'presencia-digital', responseScore: 70, responseReason: null,
    priorityScore: 70, scoredAt: null, updatedAt: 'x',
  })
}

function approved(draft: DraftRecord, changes: Partial<DraftRecord> = {}): DraftRecord {
  const next = { ...draft, status: 'APROBADO' as const, textVersion: 1, ...changes }
  updateDraft(next)
  return next
}

test('«Redactar de nuevo» retira el mensaje y devuelve el negocio a la cola', () => {
  useDatabase(open(':memory:'))
  lead(1, 'LISTO_PARA_ENVIAR')
  const first = approved(createDraft(1, 'La Espiga', 'WHATSAPP', '573001234567'))
  assert.equal(redraftDraft(first.id).status, 'DESCARTADO')
  assert.equal(getLeadState(1)?.stage, 'SELECCIONADO')

  lead(2, 'LISTO_PARA_ENVIAR')
  const touch = approved(createDraft(2, 'La Espiga', 'WHATSAPP', '573001234567', { touch: 1, parentId: null }))
  redraftDraft(touch.id)
  assert.equal(getLeadState(2)?.stage, 'SEGUIMIENTO_PENDIENTE')

  lead(3, 'LISTO_PARA_ENVIAR')
  const reply = approved(createDraft(3, 'La Espiga', 'WHATSAPP', '573001234567', { touch: 0, parentId: null, kind: 'RESPUESTA', inboxId: 1 }))
  redraftDraft(reply.id)
  assert.equal(getLeadState(3)?.stage, 'POR_RESPONDER')
})

test('no se puede redactar de nuevo un mensaje ya enviado', () => {
  useDatabase(open(':memory:'))
  const sent = createDraft(4, 'La Espiga', 'WHATSAPP', '573001234567')
  updateDraft({ ...sent, status: 'ENVIADO', sentAt: '2026-10-24T15:00:00.000Z' })
  assert.throws(() => redraftDraft(sent.id), /ya se envió/)
})

test('la versión nueva retira solo los mensajes sin enviar de la guía anterior', () => {
  useDatabase(open(':memory:'))
  lead(10, 'LISTO_PARA_ENVIAR')
  const oldFirst = approved(createDraft(10, 'Viejo primero', 'WHATSAPP', '573001234567'))
  lead(11, 'LISTO_PARA_ENVIAR')
  const oldTouch = approved(createDraft(11, 'Viejo toque', 'WHATSAPP', '573001234567', { touch: 1, parentId: null }))
  lead(12, 'LISTO_PARA_ENVIAR')
  const oldScheduled = approved(createDraft(12, 'Viejo programado', 'EMAIL', 'a@b.co'), { status: 'PROGRAMADO', sendAfter: '2026-10-25T15:00:00.000Z' })
  lead(13, 'LISTO_PARA_ENVIAR')
  const oldSent = createDraft(13, 'Viejo enviado', 'WHATSAPP', '573001234567')
  updateDraft({ ...oldSent, status: 'ENVIADO', textVersion: 1, sentAt: '2026-10-24T15:00:00.000Z' })
  lead(14, 'LISTO_PARA_ENVIAR')
  const oldReply = approved(createDraft(14, 'Vieja respuesta', 'WHATSAPP', '573001234567', { touch: 0, parentId: null, kind: 'RESPUESTA', inboxId: 1 }))
  lead(15, 'LISTO_PARA_ENVIAR')
  const current = approved(createDraft(15, 'Actual', 'WHATSAPP', '573001234567'), { textVersion: DRAFT_TEXT_VERSION })
  // Aplazados: si fallaron el QA con la guía anterior, también se rehacen.
  lead(16, 'APLAZADO')
  const oldPostponed = approved(createDraft(16, 'Viejo aplazado', 'WHATSAPP', '573001234567'), { status: 'APLAZADO' })
  lead(17, 'APLAZADO')
  const currentPostponed = approved(createDraft(17, 'Aplazado actual', 'WHATSAPP', '573001234567'), { status: 'APLAZADO', textVersion: DRAFT_TEXT_VERSION })
  lead(18, 'POR_RESPONDER')
  const oldPostponedReply = approved(createDraft(18, 'Vieja respuesta aplazada', 'WHATSAPP', '573001234567', { touch: 0, parentId: null, kind: 'RESPUESTA', inboxId: 1 }), { status: 'APLAZADO' })

  assert.deepEqual(
    staleDrafts().map((draft) => draft.id).sort(),
    [oldFirst.id, oldTouch.id, oldScheduled.id, oldPostponed.id].sort(),
  )
  assert.equal(retiredPendingCount(), 0)
  assert.equal(retireStaleDrafts(), 4)
  assert.equal(getDraft(oldFirst.id)?.status, 'DESCARTADO')
  assert.equal(getLeadState(10)?.stage, 'SELECCIONADO')
  assert.equal(getLeadState(11)?.stage, 'SEGUIMIENTO_PENDIENTE')
  assert.equal(getDraft(oldScheduled.id)?.status, 'DESCARTADO')
  assert.equal(getDraft(oldScheduled.id)?.sendAfter, null)
  assert.equal(getDraft(oldPostponed.id)?.status, 'DESCARTADO')
  assert.equal(getLeadState(16)?.stage, 'SELECCIONADO')
  assert.equal(getDraft(oldSent.id)?.status, 'ENVIADO')
  assert.equal(getDraft(oldReply.id)?.status, 'APROBADO')
  assert.equal(getDraft(current.id)?.status, 'APROBADO')
  assert.equal(getDraft(currentPostponed.id)?.status, 'APLAZADO')
  assert.equal(getDraft(oldPostponedReply.id)?.status, 'APLAZADO')
  // Aviso en «Para enviar»: cuenta los retirados que aún no tienen mensaje nuevo.
  assert.equal(retiredPendingCount(), 4)
  createDraft(10, 'Nuevo primero', 'WHATSAPP', '573001234567')
  assert.equal(retiredPendingCount(), 3)
  lead(11, 'DESCARTADO')
  assert.equal(retiredPendingCount(), 2)
})
