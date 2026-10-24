import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { JobState } from '@/components/JobProgress'
import { api, type ApiError } from '@/lib/api'
import type { OutboxDraft, OutboxResponse } from './types'

const POLL_MS = 3_000

export function useOutbox() {
  return useQuery({
    queryKey: ['outbox'],
    queryFn: () => api.get<OutboxResponse>('/outbox'),
    refetchInterval: (current) =>
      current.state.data?.job.running || (current.state.data?.scheduled.length ?? 0) > 0 ? POLL_MS : false,
  })
}

function useOutboxMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation<TResult, ApiError, TInput>({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['outbox'] })
      void queryClient.invalidateQueries({ queryKey: ['prioritization'] })
    },
  })
}

export const useStartComposition = () => useOutboxMutation<void, JobState>(() => api.post<JobState>('/outbox/compose'))
export const useMarkSent = () => useOutboxMutation<number, OutboxDraft>((id) => api.post<OutboxDraft>(`/outbox/${id}/sent`))
export const useScheduleEmail = () => useOutboxMutation<number, OutboxDraft>((id) => api.post<OutboxDraft>(`/outbox/${id}/send`))
export const useCancelScheduled = () => useOutboxMutation<number, OutboxDraft>((id) => api.post<OutboxDraft>(`/outbox/${id}/cancel`))
export const useRetryCrm = () => useOutboxMutation<number, OutboxDraft>((id) => api.post<OutboxDraft>(`/outbox/${id}/crm-retry`))
export const useRedraft = () => useOutboxMutation<number, OutboxDraft>((id) => api.post<OutboxDraft>(`/outbox/${id}/redraft`))
export const useDiscardDraft = () => useOutboxMutation<number, OutboxDraft>((id) => api.post<OutboxDraft>(`/outbox/${id}/discard`))
