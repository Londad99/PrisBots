import { useQuery } from '@tanstack/react-query'
import { api, type ApiError } from '@/lib/api'

/** Espejo de server/src/consultation/consultation.ts. */
export interface ConsultationSummary {
  leadId: number
  business: string
}

export interface Consultation {
  business: string
  packageName: string | null
  known: string[]
  theirMessage: string | null
  guide: string
}

export const useConsultationCandidates = () =>
  useQuery<ConsultationSummary[], ApiError>({ queryKey: ['consultation'], queryFn: () => api.get<ConsultationSummary[]>('/consultation') })

export const useConsultation = (leadId: number) =>
  useQuery<Consultation, ApiError>({ queryKey: ['consultation', leadId], queryFn: () => api.get<Consultation>(`/consultation/${leadId}`) })
