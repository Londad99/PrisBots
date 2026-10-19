import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { JobState } from '@/components/JobProgress'
import { api, type ApiError } from '@/lib/api'
import type { ProspectingResponse } from './types'

const POLL_MS = 2_000

export function useProspecting() {
  return useQuery({
    queryKey: ['prospecting'],
    queryFn: () => api.get<ProspectingResponse>('/prospecting'),
    refetchInterval: (current) => (current.state.data?.job.running ? POLL_MS : false),
  })
}

export function useStartProspecting() {
  const queryClient = useQueryClient()
  return useMutation<JobState, ApiError, void>({
    mutationFn: () => api.post<JobState>('/prospecting/run'),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['prospecting'] }),
  })
}
