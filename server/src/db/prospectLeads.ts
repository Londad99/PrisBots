import { db } from './database.js'

/**
 * Lo que decidió el bot prospector con cada negocio importado (fase 7b):
 * LISTO = investigado y en «Listo para contactar» · DESCARTADO = descartado en el CRM con su motivo ·
 * DUDOSO = no se atrevió a decidir; queda para que lo mires si quieres · ERROR = falló algo técnico, se reintenta.
 */
export type ProspectOutcome = 'LISTO' | 'DESCARTADO' | 'DUDOSO' | 'ERROR'

export interface ProspectLead {
  leadId: number
  business: string
  outcome: ProspectOutcome
  reason: string
  level: string | null
  /** Pasos y problemas, para entender la decisión. */
  detail: string[]
  updatedAt: string
}

interface Row {
  lead_id: number
  business: string
  outcome: ProspectOutcome
  reason: string
  level: string | null
  detail: string
  updated_at: string
}

function fromRow(row: Row): ProspectLead {
  return {
    leadId: row.lead_id,
    business: row.business,
    outcome: row.outcome,
    reason: row.reason,
    level: row.level,
    detail: JSON.parse(row.detail) as string[],
    updatedAt: row.updated_at,
  }
}

export function saveProspectLead(entry: Omit<ProspectLead, 'updatedAt'>, now = new Date()): void {
  db()
    .prepare(
      `INSERT INTO prospect_lead (lead_id, business, outcome, reason, level, detail, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(lead_id) DO UPDATE SET business = excluded.business, outcome = excluded.outcome, reason = excluded.reason,
         level = excluded.level, detail = excluded.detail, updated_at = excluded.updated_at`,
    )
    .run(entry.leadId, entry.business, entry.outcome, entry.reason, entry.level, JSON.stringify(entry.detail), now.toISOString())
}

export function getProspectLead(leadId: number): ProspectLead | null {
  const row = db().prepare('SELECT * FROM prospect_lead WHERE lead_id = ?').get(leadId) as Row | undefined
  return row ? fromRow(row) : null
}

/** Lo que decidió el bot con cada uno de esos negocios (los que no aparecen no tienen decisión). */
export function prospectOutcomes(leadIds: number[]): Map<number, ProspectOutcome> {
  if (leadIds.length === 0) return new Map()
  const rows = db()
    .prepare(`SELECT lead_id, outcome FROM prospect_lead WHERE lead_id IN (${leadIds.map(() => '?').join(', ')})`)
    .all(...leadIds) as Array<{ lead_id: number; outcome: ProspectOutcome }>
  return new Map(rows.map((row) => [row.lead_id, row.outcome]))
}

export function listProspectLeads(outcomes: ProspectOutcome[], limit = 60): ProspectLead[] {
  const placeholders = outcomes.map(() => '?').join(', ')
  const rows = db()
    .prepare(`SELECT * FROM prospect_lead WHERE outcome IN (${placeholders}) ORDER BY updated_at DESC LIMIT ?`)
    .all(...outcomes, limit) as unknown as Row[]
  return rows.map(fromRow)
}

/** Los que ya tienen decisión y no se vuelven a procesar solos (los ERROR sí se reintentan). */
export function decidedLeadIds(): Set<number> {
  const rows = db().prepare("SELECT lead_id FROM prospect_lead WHERE outcome <> 'ERROR'").all() as Array<{ lead_id: number }>
  return new Set(rows.map((row) => row.lead_id))
}
