import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { JobState } from '@/components/JobProgress'
import { api, type ApiError } from '@/lib/api'
import type { ProspectingResponse } from './types'

const POLL_MS = 2_000

export function useProspecting() {
  return useQuery({
    queryKey: ['prospecting'],
    queryFn: () => api.get<ProspectingResponse>('/prospecting'),
    refetchInterval: (current) =>
      current.state.data?.job.running || current.state.data?.investigation.job.running ? POLL_MS : false,
  })
}

function useProspectingMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation<unknown, ApiError, TInput>({
    mutationFn,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['prospecting'] }),
  })
}

export const useStartInvestigation = () => useProspectingMutation<number>((limit) => api.post('/prospecting/investigate', { limit }))
export const useContinueDoubt = () => useProspectingMutation<number>((leadId) => api.post(`/prospecting/doubts/${leadId}/continue`))
export const useDiscardDoubt = () => useProspectingMutation<number>((leadId) => api.post(`/prospecting/doubts/${leadId}/discard`))

export function useStartProspecting() {
  const queryClient = useQueryClient()
  return useMutation<JobState, ApiError, void>({
    mutationFn: () => api.post<JobState>('/prospecting/run'),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['prospecting'] }),
  })
}
