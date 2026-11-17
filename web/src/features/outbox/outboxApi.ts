import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { JobState } from '@/components/JobProgress'
import { enqueue, OPERATOR_TIMEOUT_MS, trackConnection } from '@/features/access/offline'
import { api, isConnectionError, type ApiError } from '@/lib/api'
import type { OutboxDraft, OutboxResponse, VariantResult } from './types'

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
export const useRedraftAll = () => useOutboxMutation<void, { retired: number }>(() => api.post<{ retired: number }>('/outbox/redraft-all'))
export const useMarkSentBatch = () =>
  useOutboxMutation<number[], { sent: number; failed: string[] }>((ids) => api.post<{ sent: number; failed: string[] }>('/outbox/sent-batch', { ids }))
export const useResumeColdEmails = () => useOutboxMutation<void, { ok: boolean }>(() => api.post<{ ok: boolean }>('/outbox/resume-cold-emails'))

/** Lo que ve la operadora por Tailscale (solo WhatsApp e Instagram listos). Sin conexión, se queda con lo último. */
export function useOperatorDrafts() {
  return useQuery<OutboxDraft[], ApiError>({
    queryKey: ['operator', 'drafts'],
    queryFn: () => trackConnection(api.get<OutboxDraft[]>('/operator/drafts', { timeoutMs: OPERATOR_TIMEOUT_MS })),
    refetchInterval: 60_000,
    retry: (count, error) => !isConnectionError(error) && count < 2,
  })
}

/** «Ya lo envié»: si PrisBots no contesta, queda en la fila y se sube cuando vuelva (null = en la fila). */
export function useOperatorMarkSent() {
  const queryClient = useQueryClient()
  return useMutation<OutboxDraft | null, ApiError, number>({
    mutationFn: async (id) => {
      try {
        return await api.post<OutboxDraft>(`/operator/drafts/${id}/sent`, undefined, { timeoutMs: OPERATOR_TIMEOUT_MS })
      } catch (error) {
        if (!isConnectionError(error)) throw error
        const business = queryClient.getQueryData<OutboxDraft[]>(['operator', 'drafts'])?.find((draft) => draft.id === id)?.business ?? `Mensaje ${id}`
        enqueue({ kind: 'sent', draftId: id, business })
        return null
      }
    },
    onSuccess: (result) => {
      if (result) void queryClient.invalidateQueries({ queryKey: ['operator'] })
    },
  })
}

export const OPERATOR_FILE_URL = '/api/outbox/operator.html'
export const useMarkNotSeen = () => useOutboxMutation<number, OutboxDraft>((id) => api.post<OutboxDraft>(`/outbox/${id}/not-seen`))

/** Respuestas por alternativa del primer mensaje; se invalida con todo lo de «outbox». */
export function useVariantStats() {
  return useQuery<VariantResult[], ApiError>({ queryKey: ['outbox', 'variants'], queryFn: () => api.get<VariantResult[]>('/outbox/variants') })
}

export const useConfirmRecipient = () =>
  useOutboxMutation<number, OutboxDraft>((id) => api.post<OutboxDraft>(`/outbox/${id}/confirm-recipient`))
export const useDiscardDraft = () => useOutboxMutation<number, OutboxDraft>((id) => api.post<OutboxDraft>(`/outbox/${id}/discard`))
