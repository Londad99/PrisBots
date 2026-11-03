import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, isConnectionError, type ApiError } from '@/lib/api'
import type { ManualReplyInput } from '@/features/replies/repliesApi'
import type { InboxMessage, ReplyClass } from '@/features/replies/types'
import { enqueue, OPERATOR_TIMEOUT_MS, trackConnection } from './offline'

/** Espejo de server/src/routes/operator.ts. */

export interface OperatorSentChat {
  draftId: number
  business: string
  channel: 'EMAIL' | 'WHATSAPP' | 'INSTAGRAM'
  recipient: string
  sentAt: string | null
  reply: { classification: ReplyClass | null; receivedAt: string } | null
}

export interface QuickReply {
  title: string
  registerAs: string | null
  reply: string
  note: string
}

/** Sin conexión, la consulta se queda con lo último que trajo y no reintenta en vano. */
function operatorQuery<T>(key: string, path: string, refetchInterval?: number) {
  return {
    queryKey: ['operator', key],
    queryFn: () => trackConnection(api.get<T>(path, { timeoutMs: OPERATOR_TIMEOUT_MS })),
    refetchInterval,
    retry: (count: number, error: ApiError) => !isConnectionError(error) && count < 2,
  }
}

export function useOperatorSent() {
  return useQuery<OperatorSentChat[], ApiError>(operatorQuery<OperatorSentChat[]>('sent', '/operator/sent', 60_000))
}

export function useQuickReplies() {
  return useQuery<QuickReply[], ApiError>(operatorQuery<QuickReply[]>('quick-replies', '/operator/quick-replies'))
}

export interface AssistantStatus {
  ready: boolean
  version: string | null
  /** Su IP y el puerto donde PrisBots busca su OpenCode: para armarle el comando. */
  host: string
  port: number
}

export function useAssistantStatus() {
  return useQuery<AssistantStatus, ApiError>({ queryKey: ['operator', 'assistant'], queryFn: () => api.get<AssistantStatus>('/operator/assistant') })
}

export interface AssistantInput {
  sessionId: string | null
  text: string
  draftId: number | null
}

/** Un mensaje a su asistente; la respuesta puede tardar lo que tarde su modelo. */
export const useAskAssistant = () =>
  useMutation<{ sessionId: string; reply: string }, ApiError, AssistantInput>({
    mutationFn: (input) => api.post<{ sessionId: string; reply: string }>('/operator/assistant/messages', input),
  })

/**
 * Anotar lo que respondió un negocio: si le interesa o pregunta, la respuesta con la propuesta llega
 * a «Para enviar». Si PrisBots no contesta, queda en la fila (null) y se sube cuando vuelva.
 */
export function useOperatorReply() {
  const queryClient = useQueryClient()
  return useMutation<InboxMessage | null, ApiError, ManualReplyInput>({
    mutationFn: async ({ draftId, ...reply }) => {
      try {
        return await api.post<InboxMessage>(`/operator/drafts/${draftId}/reply`, reply, { timeoutMs: OPERATOR_TIMEOUT_MS })
      } catch (error) {
        if (!isConnectionError(error)) throw error
        const business = queryClient.getQueryData<OperatorSentChat[]>(['operator', 'sent'])?.find((chat) => chat.draftId === draftId)?.business ?? `Mensaje ${draftId}`
        enqueue({ kind: 'reply', draftId, business, reply })
        return null
      }
    },
    onSuccess: (result) => {
      if (result) void queryClient.invalidateQueries({ queryKey: ['operator'] })
    },
  })
}
