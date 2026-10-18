import assert from 'node:assert/strict'
import { test } from 'node:test'
import { open, useDatabase } from '../db/database.js'
import { addExclusion, exclusionKey, insertInboxMessage, isExcluded, listInboxByStatus } from '../db/inbox.js'
import { outcomeFor } from './applyReply.js'

const today = () => '2026-10-19'

test('qué se hace con cada tipo de respuesta', () => {
  const interested = outcomeFor('INTERESADO', 'La Espiga', 'Quiere la consulta', null, today)
  assert.equal(interested.stage, 'POR_RESPONDER')
  assert.equal(interested.crmStatus, 'RESPONDIO')
  assert.deepEqual(interested.followUp, { title: 'Responder a La Espiga: Quiere la consulta', dueDate: '2026-10-19', priority: 'ALTA' })

  const later = outcomeFor('MAS_ADELANTE', 'La Espiga', 'En enero', '2027-01-15', today)
  assert.equal(later.followUp?.dueDate, '2027-01-15')

  const no = outcomeFor('NO_INTERESADO', 'La Espiga', 'Ya tiene web', null, today)
  assert.equal(no.discardNote, 'Respondió que no le interesa: Ya tiene web')
  assert.equal(no.exclude, false)

  const optOut = outcomeFor('BAJA', 'La Espiga', 'No escriban más', null, today)
  assert.equal(optOut.exclude, true)
  assert.equal(optOut.stage, 'BAJA')

  // Una respuesta automática no cambia nada: la secuencia sigue.
  assert.deepEqual(outcomeFor('AUTOMATICA', 'La Espiga', 'Fuera de oficina', null, today), {
    stage: null, crmStatus: null, discardNote: null, followUp: null, exclude: false,
  })
})

test('la lista de exclusión compara correos, móviles y usuarios igual', () => {
  useDatabase(open(':memory:'))
  assert.equal(exclusionKey(' Marta@LaEspiga.co '), 'marta@laespiga.co')
  assert.equal(exclusionKey('+57 300 123 4567'), '573001234567')
  assert.equal(exclusionKey('300 123 4567'), '573001234567')
  assert.equal(exclusionKey('@LaEspiga'), 'laespiga')
  addExclusion('300-123-4567', 1, 'Pidió no recibir más mensajes')
  assert.equal(isExcluded('573001234567'), true)
  assert.equal(isExcluded('marta@laespiga.co'), false)
})

test('un mismo correo (Message-ID) no se guarda dos veces', () => {
  useDatabase(open(':memory:'))
  const message = {
    messageId: '<r1@gmail.com>', inReplyTo: null, fromAddress: 'marta@laespiga.co', fromName: null, subject: 'Re: hola',
    receivedAt: '2026-10-19T15:00:00.000Z', body: 'Me interesa', kind: 'RESPUESTA' as const, channel: 'EMAIL' as const,
    draftId: 1, leadId: 10, business: 'La Espiga', status: 'NUEVA' as const,
  }
  assert.notEqual(insertInboxMessage(message), null)
  assert.equal(insertInboxMessage(message), null)
  assert.equal(listInboxByStatus('NUEVA').length, 1)
})
