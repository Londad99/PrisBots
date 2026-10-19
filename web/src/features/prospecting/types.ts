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

export interface ProspectingResponse {
  job: JobState
  preview: ProspectPreview | null
  previewError: string | null
  recent: ProspectSearchLog[]
}

export const SKIP_LABEL: Record<string, string> = {
  YA_EN_CRM: 'ya en el CRM',
  NO_INTERESA: 'marcados «no interesa»',
  CERRADO: 'cerrados',
  RECHAZADO_POR_CRM: 'rechazados por el CRM',
}
