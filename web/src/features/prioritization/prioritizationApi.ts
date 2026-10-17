import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { JobState } from '@/components/JobProgress'
import { api, type ApiError } from '@/lib/api'
import type { PrioritizationResponse } from './types'

const POLL_MS = 2_000

export function usePrioritization() {
  return useQuery({
    queryKey: ['prioritization'],
    queryFn: () => api.get<PrioritizationResponse>('/prioritization'),
    refetchInterval: (current) => (current.state.data?.job.running ? POLL_MS : false),
  })
}

export function useStartPrioritization() {
  const queryClient = useQueryClient()
  return useMutation<JobState, ApiError, { forceRescore: boolean }>({
    mutationFn: (options) => api.post<JobState>('/prioritization/run', options),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['prioritization'] }),
  })
}
