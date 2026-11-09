import type { Review } from '../agents/reviewer.js'
import type { Strategy } from '../agents/strategist.js'
import { db } from './database.js'
import type { Channel } from './leadState.js'

/**
 * Borradores de mensajes. EN_CURSO mientras los agentes trabajan; APROBADO cuando los dos
 * supervisores lo aprueban (queda en «Para enviar»); APLAZADO tras 4 intentos fallidos.
 */
export type DraftStatus = 'EN_CURSO' | 'APROBADO' | 'PROGRAMADO' | 'APLAZADO' | 'ENVIADO' | 'DESCARTADO'
/** CONTACTO: primer mensaje o toque · RESPUESTA: contesta a quien mostró interés, con la propuesta y el precio. */
export type DraftKind = 'CONTACTO' | 'RESPUESTA'
/** Versión de las reglas de redacción. Súbela cuando cambie la guía: el piloto retira lo redactado con una anterior. */
export const DRAFT_TEXT_VERSION = 3
/** Motivo con el que queda un mensaje retirado por versión: sirve para avisar en «Para enviar». */
export const RETIRED_REASON = 'Versión anterior de la redacción'

export interface AttemptLog {
  attempt: number
  /** Problemas de los controles (verificador, QA) o de los supervisores. */
  problems: string[]
  correctorChanges: string[]
  correctorSkipped: string | null
}

export interface DraftRecord {
  id: number
  leadId: number
  business: string
  channel: Exclude<Channel, 'NONE'>
  /** Correo, número de WhatsApp (57…) o usuario de Instagram. No sale hacia los LLM. */
  recipient: string
  status: DraftStatus
  attempts: number
  packageId: string | null
  strategy: Strategy | null
  subject: string | null
  body: string | null
  signature: string | null
  reviews: Review[]
  history: AttemptLog[]
  error: string | null
  createdAt: string
  updatedAt: string
  sentAt: string | null
  /** Correo programado: cuándo sale (UTC). */
  sendAfter: string | null
  messageId: string | null
  /** 0 = primer mensaje; 1, 2 y 3 = toques de seguimiento. */
  touch: number
  /** El mensaje anterior del mismo hilo (para responder en el hilo del correo). */
  parentId: number | null
  kind: DraftKind
  /** RESPUESTA: el mensaje del negocio que contesta. */
  inboxId: number | null
  /** Versión de la guía con la que se redactó (DRAFT_TEXT_VERSION). */
  textVersion: number
}

interface Row {
  id: number
  lead_id: number
  business: string
  channel: Exclude<Channel, 'NONE'>
  recipient: string
  status: DraftStatus
  attempts: number
  package_id: string | null
  strategy: string | null
  subject: string | null
  body: string | null
  signature: string | null
  review: string | null
  history: string
  error: string | null
  created_at: string
  updated_at: string
  sent_at: string | null
  send_after: string | null
  message_id: string | null
  touch: number
  parent_id: number | null
  kind: DraftKind
  inbox_id: number | null
  text_version: number
}

function fromRow(row: Row): DraftRecord {
  return {
    id: row.id,
    leadId: row.lead_id,
    business: row.business,
    channel: row.channel,
    recipient: row.recipient,
    status: row.status,
    attempts: row.attempts,
    packageId: row.package_id,
    strategy: row.strategy ? (JSON.parse(row.strategy) as Strategy) : null,
    subject: row.subject,
    body: row.body,
    signature: row.signature,
    reviews: row.review ? (JSON.parse(row.review) as Review[]) : [],
    history: JSON.parse(row.history) as AttemptLog[],
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sentAt: row.sent_at,
    sendAfter: row.send_after,
    messageId: row.message_id,
    touch: row.touch,
    parentId: row.parent_id,
    kind: row.kind,
    inboxId: row.inbox_id,
    textVersion: row.text_version,
  }
}

export function createDraft(
  leadId: number,
  business: string,
  channel: DraftRecord['channel'],
  recipient: string,
  thread: { touch: number; parentId: number | null; kind?: DraftKind; inboxId?: number | null } = { touch: 0, parentId: null },
): DraftRecord {
  const now = new Date().toISOString()
  const result = db()
    .prepare(
      `INSERT INTO draft (lead_id, business, channel, recipient, status, touch, parent_id, kind, inbox_id, text_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'EN_CURSO', ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      leadId, business, channel, recipient, thread.touch, thread.parentId, thread.kind ?? 'CONTACTO', thread.inboxId ?? null,
      DRAFT_TEXT_VERSION, now, now,
    )
  return getDraft(Number(result.lastInsertRowid)) as DraftRecord
}

export function getDraft(id: number): DraftRecord | null {
  const row = db().prepare('SELECT * FROM draft WHERE id = ?').get(id) as Row | undefined
  return row ? fromRow(row) : null
}

/** El borrador vigente de un negocio (en curso o aprobado), si lo hay. */
export function activeDraftFor(leadId: number): DraftRecord | null {
  const row = db()
    .prepare("SELECT * FROM draft WHERE lead_id = ? AND status IN ('EN_CURSO', 'APROBADO', 'PROGRAMADO') ORDER BY id DESC LIMIT 1")
    .get(leadId) as Row | undefined
  return row ? fromRow(row) : null
}

/** La respuesta (con propuesta) que se redactó para un negocio desde `sinceIso`, en cualquier estado. */
export function latestReplyDraftFor(leadId: number, sinceIso: string): DraftRecord | null {
  const row = db()
    .prepare("SELECT * FROM draft WHERE lead_id = ? AND kind = 'RESPUESTA' AND created_at >= ? ORDER BY id DESC LIMIT 1")
    .get(leadId, sinceIso) as Row | undefined
  return row ? fromRow(row) : null
}

export function listDrafts(statuses: DraftStatus[]): DraftRecord[] {
  const placeholders = statuses.map(() => '?').join(', ')
  const rows = db()
    .prepare(`SELECT * FROM draft WHERE status IN (${placeholders}) ORDER BY updated_at DESC`)
    .all(...statuses) as unknown as Row[]
  return rows.map(fromRow)
}

/**
 * Mensajes retirados por versión que todavía esperan su redacción nueva: el negocio volvió a la
 * cola y aún no tiene un borrador posterior.
 */
export function retiredPendingCount(): number {
  const row = db()
    .prepare(
      `SELECT COUNT(*) AS total FROM draft d
       JOIN lead_state l ON l.lead_id = d.lead_id
       WHERE d.status = 'DESCARTADO' AND d.error = ?
         AND l.stage IN ('SELECCIONADO', 'SEGUIMIENTO_PENDIENTE', 'POR_RESPONDER')
         AND NOT EXISTS (SELECT 1 FROM draft newer WHERE newer.lead_id = d.lead_id AND newer.id > d.id)`,
    )
    .get(RETIRED_REASON) as { total: number }
  return row.total
}

export function updateDraft(draft: DraftRecord): void {
  db()
    .prepare(
      `UPDATE draft SET status = ?, attempts = ?, package_id = ?, strategy = ?, subject = ?, body = ?, signature = ?,
         review = ?, history = ?, error = ?, updated_at = ?, sent_at = ?, send_after = ?, message_id = ?,
         text_version = ? WHERE id = ?`,
    )
    .run(
      draft.status, draft.attempts, draft.packageId, draft.strategy ? JSON.stringify(draft.strategy) : null,
      draft.subject, draft.body, draft.signature, JSON.stringify(draft.reviews), JSON.stringify(draft.history),
      draft.error, new Date().toISOString(), draft.sentAt, draft.sendAfter, draft.messageId, draft.textVersion, draft.id,
    )
}

/** Correos de prospección enviados o programados entre dos instantes (un día de Colombia), para el cupo. Las respuestas no cuentan. */
export function emailsUsedBetween(startIso: string, endIso: string): number {
  const row = db()
    .prepare(
      `SELECT COUNT(*) AS total FROM draft WHERE channel = 'EMAIL' AND kind = 'CONTACTO' AND (
         (status = 'ENVIADO' AND sent_at >= ? AND sent_at < ?) OR (status = 'PROGRAMADO' AND send_after >= ? AND send_after < ?))`,
    )
    .get(startIso, endIso, startIso, endIso) as { total: number }
  return row.total
}

/** El último correo que salió de verdad (sin contar los programados). */
export function lastEmailSentAt(): Date | null {
  const row = db()
    .prepare(`SELECT MAX(sent_at) AS last FROM draft WHERE channel = 'EMAIL' AND status = 'ENVIADO'`)
    .get() as { last: string | null }
  return row.last ? new Date(row.last) : null
}

/** El último correo enviado o programado: el siguiente debe dejar una separación. */
export function lastEmailSendAt(): Date | null {
  const row = db()
    .prepare(
      `SELECT MAX(at) AS last FROM (
         SELECT sent_at AS at FROM draft WHERE channel = 'EMAIL' AND status = 'ENVIADO'
         UNION ALL SELECT send_after AS at FROM draft WHERE channel = 'EMAIL' AND status = 'PROGRAMADO')`,
    )
    .get() as { last: string | null }
  return row.last ? new Date(row.last) : null
}

/** Los mensajes enviados a un negocio, del primero al último (el hilo). */
export function sentThread(leadId: number): DraftRecord[] {
  const rows = db()
    .prepare("SELECT * FROM draft WHERE lead_id = ? AND status = 'ENVIADO' ORDER BY touch, sent_at")
    .all(leadId) as unknown as Row[]
  return rows.map(fromRow)
}

/** Borradores sin enviar de un negocio (aprobados o programados): si responde, ya no se envían. */
export function unsentDraftsFor(leadId: number): DraftRecord[] {
  const rows = db()
    .prepare("SELECT * FROM draft WHERE lead_id = ? AND status IN ('APROBADO', 'PROGRAMADO')")
    .all(leadId) as unknown as Row[]
  return rows.map(fromRow)
}

/** Correos programados cuya hora ya llegó. */
/**
 * Otra ficha ya tiene un primer mensaje en marcha o enviado a esa dirección: el CRM a veces tiene
 * el mismo negocio dos veces (p. ej. Heladería Boquitas, 2026-10-26) y no se le escribe dos veces.
 */
export function recipientTakenBy(recipient: string, leadId: number, statuses: DraftRecord['status'][]): DraftRecord | null {
  const row = db()
    .prepare(
      `SELECT * FROM draft WHERE lower(recipient) = lower(?) AND lead_id <> ? AND kind = 'CONTACTO'
       AND status IN (${statuses.map(() => '?').join(', ')}) ORDER BY id LIMIT 1`,
    )
    .get(recipient, leadId, ...statuses) as unknown as Row | undefined
  return row ? fromRow(row) : null
}

export function dueEmails(nowIso: string): DraftRecord[] {
  const rows = db()
    .prepare("SELECT * FROM draft WHERE status = 'PROGRAMADO' AND send_after <= ? ORDER BY send_after")
    .all(nowIso) as unknown as Row[]
  return rows.map(fromRow)
}
