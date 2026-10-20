import type { JobState } from '@/components/JobProgress'

export interface PlannedSearch {
  term: string
  category: string
  area: string
}

export interface ProspectPreview {
  allowance: { imports: number; searches: number; reason: string | null }
  backlog: number
  importedToday: number
  placesUsed: number
  placesLimit: number
  next: PlannedSearch[]
  pendingSearches: number
}

export interface ProspectSearchLog {
  id: number
  term: string
  area: string
  page: number
  fromCache: boolean
  results: number
  imported: number
  skipped: Record<string, number>
  error: string | null
  createdAt: string
}

export type ProspectOutcome = 'LISTO' | 'DESCARTADO' | 'DUDOSO' | 'ERROR'

export interface ProspectLead {
  leadId: number
  business: string
  outcome: ProspectOutcome
  reason: string
  level: string | null
  detail: string[]
  updatedAt: string
}

export const OUTCOME_META: Record<ProspectOutcome, { label: string; tone: string }> = {
  LISTO: { label: 'Listo para contactar', tone: 'teal' },
  DESCARTADO: { label: 'Descartado', tone: 'gray' },
  DUDOSO: { label: 'Dudoso', tone: 'yellow' },
  ERROR: { label: 'Error', tone: 'red' },
}

export interface ProspectingResponse {
  job: JobState
  preview: ProspectPreview | null
  previewError: string | null
  recent: ProspectSearchLog[]
  investigation: {
    job: JobState
    doubts: ProspectLead[]
    results: ProspectLead[]
  }
}

export const SKIP_LABEL: Record<string, string> = {
  YA_EN_CRM: 'ya en el CRM',
  NO_INTERESA: 'marcados «no interesa»',
  CERRADO: 'cerrados',
  RECHAZADO_POR_CRM: 'rechazados por el CRM',
}
