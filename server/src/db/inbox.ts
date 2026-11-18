import { db } from './database.js'

/**
 * Respuestas recibidas (correo leído por IMAP o marcadas a mano en el canal asistido),
 * lista de exclusión y valores sueltos (por dónde va la lectura del buzón).
 */

/** Qué es el mensaje entrante, antes de clasificar su contenido. */
export type InboxKind = 'RESPUESTA' | 'REBOTE' | 'SIN_RELACION'
/** Qué dijo el negocio. */
export type ReplyClass = 'INTERESADO' | 'PREGUNTA' | 'MAS_ADELANTE' | 'NO_INTERESADO' | 'BAJA' | 'AUTOMATICA' | 'OTRO'
/** NUEVA: falta clasificar · PROCESADA: CRM actualizado · REVISAR: necesita tu ojo · ERROR: falló algo técnico. */
export type InboxStatus = 'NUEVA' | 'PROCESADA' | 'REVISAR' | 'ERROR'

export interface InboxMessage {
  id: number
  messageId: string | null
  inReplyTo: string | null
  fromAddress: string
  fromName: string | null
  subject: string | null
  receivedAt: string
  body: string | null
  kind: InboxKind
  channel: 'EMAIL' | 'WHATSAPP' | 'INSTAGRAM'
  draftId: number | null
  leadId: number | null
  business: string | null
  classification: ReplyClass | null
  summary: string | null
  suggestedDate: string | null
  status: InboxStatus
  error: string | null
  createdAt: string
}

interface Row {
  id: number
  message_id: string | null
  in_reply_to: string | null
  from_address: string
  from_name: string | null
  subject: string | null
  received_at: string
  body: string | null
  kind: InboxKind
  channel: InboxMessage['channel']
  draft_id: number | null
  lead_id: number | null
  business: string | null
  classification: ReplyClass | null
  summary: string | null
  suggested_date: string | null
  status: InboxStatus
  error: string | null
  created_at: string
}

function fromRow(row: Row): InboxMessage {
  return {
    id: row.id,
    messageId: row.message_id,
    inReplyTo: row.in_reply_to,
    fromAddress: row.from_address,
    fromName: row.from_name,
    subject: row.subject,
    receivedAt: row.received_at,
    body: row.body,
    kind: row.kind,
    channel: row.channel,
    draftId: row.draft_id,
    leadId: row.lead_id,
    business: row.business,
    classification: row.classification,
    summary: row.summary,
    suggestedDate: row.suggested_date,
    status: row.status,
    error: row.error,
    createdAt: row.created_at,
  }
}

export type NewInboxMessage = Omit<InboxMessage, 'id' | 'createdAt' | 'classification' | 'summary' | 'suggestedDate' | 'error'>

/** Guarda un mensaje entrante; si ya existía (mismo Message-ID), no hace nada y devuelve null. */
export function insertInboxMessage(message: NewInboxMessage): InboxMessage | null {
  const now = new Date().toISOString()
  const result = db()
    .prepare(
      `INSERT OR IGNORE INTO inbox_message (message_id, in_reply_to, from_address, from_name, subject, received_at, body,
         kind, channel, draft_id, lead_id, business, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      message.messageId, message.inReplyTo, message.fromAddress, message.fromName, message.subject, message.receivedAt,
      message.body, message.kind, message.channel, message.draftId, message.leadId, message.business, message.status, now, now,
    )
  return result.changes === 0 ? null : getInboxMessage(Number(result.lastInsertRowid))
}

export function getInboxMessage(id: number): InboxMessage | null {
  const row = db().prepare('SELECT * FROM inbox_message WHERE id = ?').get(id) as Row | undefined
  return row ? fromRow(row) : null
}

export function listInbox(limit = 100): InboxMessage[] {
  const rows = db().prepare('SELECT * FROM inbox_message ORDER BY received_at DESC LIMIT ?').all(limit) as unknown as Row[]
  return rows.map(fromRow)
}

/** La última respuesta registrada a un mensaje (para no guardar la misma dos veces). */
export function latestInboxForDraft(draftId: number): InboxMessage | null {
  const row = db().prepare('SELECT * FROM inbox_message WHERE draft_id = ? ORDER BY id DESC LIMIT 1').get(draftId) as Row | undefined
  return row ? fromRow(row) : null
}

/** La última respuesta con interés o con una pregunta de un negocio: la que contesta la fase 5b. */
export function latestInterestedReply(leadId: number): InboxMessage | null {
  const row = db()
    .prepare("SELECT * FROM inbox_message WHERE lead_id = ? AND classification IN ('INTERESADO', 'PREGUNTA') ORDER BY received_at DESC, id DESC LIMIT 1")
    .get(leadId) as Row | undefined
  return row ? fromRow(row) : null
}

/** La última respuesta registrada a cada mensaje: para que la operadora vea cuáles ya anotó. */
export function latestReplyByDraft(): Map<number, { classification: ReplyClass | null; receivedAt: string }> {
  const rows = db()
    .prepare("SELECT draft_id, classification, received_at FROM inbox_message WHERE kind = 'RESPUESTA' AND draft_id IS NOT NULL ORDER BY received_at")
    .all() as Array<{ draft_id: number; classification: ReplyClass | null; received_at: string }>
  return new Map(rows.map((row) => [row.draft_id, { classification: row.classification, receivedAt: row.received_at }]))
}

/** Cómo respondió cada negocio (null = sin clasificar todavía): para comparar las alternativas del primer mensaje. */
export function replyClassesByLead(): Map<number, Array<ReplyClass | null>> {
  const rows = db()
    .prepare("SELECT lead_id, classification FROM inbox_message WHERE kind = 'RESPUESTA' AND lead_id IS NOT NULL")
    .all() as Array<{ lead_id: number; classification: ReplyClass | null }>
  const byLead = new Map<number, Array<ReplyClass | null>>()
  for (const row of rows) byLead.set(row.lead_id, [...(byLead.get(row.lead_id) ?? []), row.classification])
  return byLead
}

/** Los envíos que rebotaron (para el freno por rebotes). */
export function bouncedDraftIds(): Set<number> {
  const rows = db().prepare("SELECT DISTINCT draft_id FROM inbox_message WHERE kind = 'REBOTE' AND draft_id IS NOT NULL").all() as Array<{ draft_id: number }>
  return new Set(rows.map((row) => row.draft_id))
}

export function listInboxByStatus(status: InboxStatus): InboxMessage[] {
  const rows = db()
    .prepare('SELECT * FROM inbox_message WHERE status = ? ORDER BY received_at')
    .all(status) as unknown as Row[]
  return rows.map(fromRow)
}

export function updateInboxMessage(
  id: number,
  changes: Partial<Pick<InboxMessage, 'classification' | 'summary' | 'suggestedDate' | 'status' | 'error'>>,
): void {
  const current = getInboxMessage(id)
  if (!current) return
  const next = { ...current, ...changes }
  db()
    .prepare(
      `UPDATE inbox_message SET classification = ?, summary = ?, suggested_date = ?, status = ?, error = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(next.classification, next.summary, next.suggestedDate, next.status, next.error, new Date().toISOString(), id)
}

/** Correo, número o usuario normalizados: así se compara siempre igual. */
export function exclusionKey(value: string): string {
  const trimmed = value.trim().toLowerCase()
  if (!/^[+\d\s()-]+$/.test(trimmed)) return trimmed.replace(/^@/, '')
  const digits = trimmed.replace(/\D/g, '')
  // Móvil colombiano sin indicativo: se guarda igual que el destinatario de WhatsApp (57…).
  return digits.length === 10 && digits.startsWith('3') ? `57${digits}` : digits
}

/** Quien pide la baja no vuelve a recibir mensajes nunca (DISENO.md, sección 11). */
export function addExclusion(value: string, leadId: number | null, reason: string): void {
  db()
    .prepare('INSERT OR IGNORE INTO exclusion (value, lead_id, reason, created_at) VALUES (?, ?, ?, ?)')
    .run(exclusionKey(value), leadId, reason, new Date().toISOString())
}

export function isExcluded(value: string): boolean {
  return db().prepare('SELECT 1 FROM exclusion WHERE value = ?').get(exclusionKey(value)) !== undefined
}

export function getValue(key: string): string | null {
  const row = db().prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value ?? null
}

export function setValue(key: string, value: string): void {
  db().prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}
