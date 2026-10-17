import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { StatusResponse } from './types'

export function useStatus() {
  return useQuery({
    queryKey: ['status'],
    queryFn: () => api.get<StatusResponse>('/status'),
  })
}
