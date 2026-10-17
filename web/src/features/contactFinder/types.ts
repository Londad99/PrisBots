/** Espejo de server/src/routes/contactFinder.ts. */

export type FinderStatus = 'FOUND' | 'NOT_FOUND' | 'ERROR'
export type Confidence = 'ALTA' | 'MEDIA' | 'BAJA'

export interface FinderRecord {
  leadId: number
  businessName: string
  searchedAt: string
  status: FinderStatus
  email: string | null
  confidence: Confidence | null
  sourceUrl: string | null
  reason: string
  candidatesSeen: number
  searchesUsed: number
  crm: 'SAVED' | 'ALREADY_HAD_EMAIL' | 'NOT_SAVED' | null
}

export interface FinderJobState {
  running: boolean
  total: number
  done: number
  found: number
  current: string | null
  startedAt: string | null
  finishedAt: string | null
  error: string | null
}

export interface ContactFinderResponse {
  job: FinderJobState
  results: FinderRecord[]
}

export const FINDER_STATUS_META: Record<FinderStatus, { label: string; tone: string }> = {
  FOUND: { label: 'Encontrado', tone: 'green' },
  NOT_FOUND: { label: 'No encontrado', tone: 'gray' },
  ERROR: { label: 'Error', tone: 'red' },
}

export const CRM_RESULT_LABEL: Record<NonNullable<FinderRecord['crm']>, string> = {
  SAVED: 'Guardado en el CRM',
  ALREADY_HAD_EMAIL: 'Un operador ya lo había puesto',
  NOT_SAVED: 'No se pudo guardar en el CRM',
}
