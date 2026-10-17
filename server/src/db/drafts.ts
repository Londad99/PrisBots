import type { Review } from '../agents/supervisors.js'
import type { Strategy } from '../agents/strategist.js'
import { db } from './database.js'
import type { Channel } from './leadState.js'

/**
 * Borradores de mensajes. EN_CURSO mientras los agentes trabajan; APROBADO cuando los dos
 * supervisores lo aprueban (queda en «Para enviar»); APLAZADO tras 4 intentos fallidos.
 */
export type DraftStatus = 'EN_CURSO' | 'APROBADO' | 'APLAZADO' | 'ENVIADO' | 'DESCARTADO'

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
  }
}

export function createDraft(leadId: number, business: string, channel: DraftRecord['channel'], recipient: string): DraftRecord {
  const now = new Date().toISOString()
  const result = db()
    .prepare(
      `INSERT INTO draft (lead_id, business, channel, recipient, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'EN_CURSO', ?, ?)`,
    )
    .run(leadId, business, channel, recipient, now, now)
  return getDraft(Number(result.lastInsertRowid)) as DraftRecord
}

export function getDraft(id: number): DraftRecord | null {
  const row = db().prepare('SELECT * FROM draft WHERE id = ?').get(id) as Row | undefined
  return row ? fromRow(row) : null
}

/** El borrador vigente de un negocio (en curso o aprobado), si lo hay. */
export function activeDraftFor(leadId: number): DraftRecord | null {
  const row = db()
    .prepare("SELECT * FROM draft WHERE lead_id = ? AND status IN ('EN_CURSO', 'APROBADO') ORDER BY id DESC LIMIT 1")
    .get(leadId) as Row | undefined
  return row ? fromRow(row) : null
}

export function listDrafts(statuses: DraftStatus[]): DraftRecord[] {
  const placeholders = statuses.map(() => '?').join(', ')
  const rows = db()
    .prepare(`SELECT * FROM draft WHERE status IN (${placeholders}) ORDER BY updated_at DESC`)
    .all(...statuses) as unknown as Row[]
  return rows.map(fromRow)
}

export function updateDraft(draft: DraftRecord): void {
  db()
    .prepare(
      `UPDATE draft SET status = ?, attempts = ?, package_id = ?, strategy = ?, subject = ?, body = ?, signature = ?,
         review = ?, history = ?, error = ?, updated_at = ?, sent_at = ? WHERE id = ?`,
    )
    .run(
      draft.status, draft.attempts, draft.packageId, draft.strategy ? JSON.stringify(draft.strategy) : null,
      draft.subject, draft.body, draft.signature, JSON.stringify(draft.reviews), JSON.stringify(draft.history),
      draft.error, new Date().toISOString(), draft.sentAt, draft.id,
    )
}

/** Mensajes ya enviados hoy (fecha de Colombia), para no pasarse del cupo. */
export function sentTodayCount(channels: Array<DraftRecord['channel']>, todayStartIso: string): number {
  const placeholders = channels.map(() => '?').join(', ')
  const row = db()
    .prepare(`SELECT COUNT(*) AS total FROM draft WHERE status = 'ENVIADO' AND sent_at >= ? AND channel IN (${placeholders})`)
    .get(todayStartIso, ...channels) as { total: number }
  return row.total
}
