import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { DATA_DIR } from '../settings/settingsStore.js'
import type { FinderOutcome } from './contactFinder.js'

/**
 * Resultados del buscador por negocio, en data/contact-finder.json.
 * Así no se repite una búsqueda (y no se gasta cupo de Brave) cada vez que se abre la app.
 * En la fase 2 pasará a SQLite junto con el resto del estado.
 */

export interface FinderRecord {
  leadId: number
  businessName: string
  searchedAt: string
  /** ERROR: falló algo técnico (red, cupo, CRM) y se puede reintentar. */
  status: FinderOutcome['status'] | 'ERROR'
  email: string | null
  confidence: FinderOutcome['confidence']
  sourceUrl: string | null
  reason: string
  candidatesSeen: number
  searchesUsed: number
  crm: 'SAVED' | 'ALREADY_HAD_EMAIL' | 'NOT_SAVED' | null
}

const FILE = `${DATA_DIR}contact-finder.json`
let cache: Map<number, FinderRecord> | null = null

async function load(): Promise<Map<number, FinderRecord>> {
  if (cache) return cache
  try {
    const records = JSON.parse(await readFile(FILE, 'utf8')) as FinderRecord[]
    cache = new Map(records.map((record) => [record.leadId, record]))
  } catch {
    cache = new Map()
  }
  return cache
}

export async function listRecords(): Promise<FinderRecord[]> {
  return [...(await load()).values()].sort((a, b) => b.searchedAt.localeCompare(a.searchedAt))
}

export async function getRecord(leadId: number): Promise<FinderRecord | undefined> {
  return (await load()).get(leadId)
}

export async function saveRecord(record: FinderRecord): Promise<void> {
  const records = await load()
  records.set(record.leadId, record)
  await mkdir(DATA_DIR, { recursive: true })
  const temporary = `${FILE}.tmp`
  await writeFile(temporary, JSON.stringify([...records.values()], null, 2), 'utf8')
  await rename(temporary, FILE)
}
