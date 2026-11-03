import { colombiaDayBounds, colombiaTime } from '../sending/rules.js'
import { db } from './database.js'

/** Registro de lo que buscó e importó el bot prospector: alimenta el panel y el cupo del día. */

export interface ProspectSearchLog {
  id: number
  term: string
  area: string
  page: number
  fromCache: boolean
  results: number
  imported: number
  /** Cuántos se saltaron por cada motivo: { YA_EN_CRM: 5, CERRADO: 1 }. */
  skipped: Record<string, number>
  error: string | null
  createdAt: string
}

interface Row {
  id: number
  term: string
  area: string
  page: number
  from_cache: number
  results: number
  imported: number
  skipped: string
  error: string | null
  created_at: string
}

function fromRow(row: Row): ProspectSearchLog {
  return {
    id: row.id,
    term: row.term,
    area: row.area,
    page: row.page,
    fromCache: row.from_cache === 1,
    results: row.results,
    imported: row.imported,
    skipped: JSON.parse(row.skipped) as Record<string, number>,
    error: row.error,
    createdAt: row.created_at,
  }
}

export function logProspectSearch(entry: Omit<ProspectSearchLog, 'id' | 'createdAt'>, now = new Date()): void {
  db()
    .prepare(
      `INSERT INTO prospect_search (term, area, page, from_cache, results, imported, skipped, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(entry.term, entry.area, entry.page, entry.fromCache ? 1 : 0, entry.results, entry.imported, JSON.stringify(entry.skipped), entry.error, now.toISOString())
}

export function recentProspectSearches(limit = 30): ProspectSearchLog[] {
  const rows = db().prepare('SELECT * FROM prospect_search ORDER BY id DESC LIMIT ?').all(limit) as unknown as Row[]
  return rows.map(fromRow)
}

/** Negocios importados hoy (día de Colombia); con `terms`, solo los de esas búsquedas. */
export function importedToday(now = new Date(), terms?: string[]): number {
  const { start, end } = colombiaDayBounds(colombiaTime(now).date)
  if (terms?.length === 0) return 0
  const byTerm = terms ? ` AND term IN (${terms.map(() => '?').join(', ')})` : ''
  const row = db()
    .prepare(`SELECT COALESCE(SUM(imported), 0) AS total FROM prospect_search WHERE created_at >= ? AND created_at < ?${byTerm}`)
    .get(start, end, ...(terms ?? [])) as { total: number }
  return row.total
}
