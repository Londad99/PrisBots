import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type ApiError } from '@/lib/api'
import type { InboxMessage, RepliesResponse, ReplyClass } from './types'

/** El servidor revisa el buzón cada 5 minutos; la pantalla se refresca cada minuto. */
const REFRESH_MS = 60_000

export function useReplies() {
  return useQuery({
    queryKey: ['replies'],
    queryFn: () => api.get<RepliesResponse>('/replies'),
    refetchInterval: REFRESH_MS,
  })
}

function useRepliesMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation<TResult, ApiError, TInput>({
    mutationFn,
    onSuccess: () => {
      for (const key of ['replies', 'outbox', 'prioritization']) void queryClient.invalidateQueries({ queryKey: [key] })
    },
  })
}

export const useCheckInbox = () => useRepliesMutation<void, { saved: number }>(() => api.post<{ saved: number }>('/replies/check'))

export interface ClassifyInput {
  id: number
  classification: ReplyClass
  date: string | null
}

export const useClassifyReply = () =>
  useRepliesMutation<ClassifyInput, InboxMessage>(({ id, ...body }) => api.post<InboxMessage>(`/replies/${id}/classify`, body))

export interface ManualReplyInput {
  draftId: number
  classification: ReplyClass
  note: string
  date: string | null
  /** Pidió la propuesta por correo, a esta dirección. */
  replyTo?: string | null
}

export const useManualReply = () =>
  useRepliesMutation<ManualReplyInput, InboxMessage>((input) => api.post<InboxMessage>('/replies/manual', input))
