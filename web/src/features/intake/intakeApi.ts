import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { IntakeResponse } from './types'

/** Cada carga recorre toda la cola del CRM: no se repite sola, solo al pulsar "Actualizar". */
export function useIntake() {
  return useQuery({
    queryKey: ['intake'],
    queryFn: () => api.get<IntakeResponse>('/intake'),
    staleTime: Infinity,
    retry: false,
  })
}
