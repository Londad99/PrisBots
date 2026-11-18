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
  /** Si pidió la propuesta: en qué va. */
  proposal: ProposalProgress | null
}

export type ProposalStep = 'PREPARANDO' | 'LISTA' | 'ENVIADA' | 'REVISAR'

export interface ProposalProgress {
  step: ProposalStep
  detail: string | null
  /** Pidió la propuesta por correo: la manda Prismond, no ella. */
  byEmail: string | null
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

/** Mientras se arma una propuesta se consulta seguido, para avisarle apenas quede lista. */
const PREPARING_POLL_MS = 10_000
const IDLE_POLL_MS = 60_000

export function useOperatorSent() {
  return useQuery<OperatorSentChat[], ApiError>({
    ...operatorQuery<OperatorSentChat[]>('sent', '/operator/sent'),
    refetchInterval: (query) => (query.state.data?.some((chat) => chat.proposal?.step === 'PREPARANDO') ? PREPARING_POLL_MS : IDLE_POLL_MS),
  })
}

export function useQuickReplies() {
  return useQuery<QuickReply[], ApiError>(operatorQuery<QuickReply[]>('quick-replies', '/operator/quick-replies'))
}

export interface AssistantStatus {
  ready: boolean
  /** Abierto con los permisos del asistente (sin comandos ni escritura). */
  locked: boolean
  version: string | null
  /** El comando de PowerShell para abrirlo bien: lo arma el servidor. */
  command: string
}

export function useAssistantStatus() {
  return useQuery<AssistantStatus, ApiError>({ queryKey: ['operator', 'assistant'], queryFn: () => api.get<AssistantStatus>('/operator/assistant') })
}

export interface AssistantInput {
  sessionId: string | null
  text: string
  draftId: number | null
}

export interface AssistantReply {
  sessionId: string
  reply: string
  model: string
  /** La clasificación que sugirió, para registrarla con un botón. */
  suggested: ReplyClass | null
}

/** Un mensaje a su asistente; la respuesta puede tardar lo que tarde su modelo. */
export const useAskAssistant = () =>
  useMutation<AssistantReply, ApiError, AssistantInput>({
    mutationFn: (input) => api.post<AssistantReply>('/operator/assistant/messages', input),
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

/** Espejo de DISCARD_REASONS en server/src/routes/operator.ts. */
export const DISCARD_REASONS = {
  NO_ES_EL_NEGOCIO: 'El contacto no es de ese negocio',
  CERRADO: 'Está cerrado o ya no existe',
  NO_APLICA: 'No encaja (ya tiene página, es una cadena, otro país…)',
  OTRO: 'Otro motivo',
} as const

export type DiscardReason = keyof typeof DISCARD_REASONS

/** «No enviar»: necesita conexión (no se deja en la fila: es una decisión que hay que ver al momento). */
export function useOperatorDiscard() {
  const queryClient = useQueryClient()
  return useMutation<unknown, ApiError, { draftId: number; reason: DiscardReason; note: string }>({
    mutationFn: ({ draftId, ...body }) => api.post(`/operator/drafts/${draftId}/discard`, body, { timeoutMs: OPERATOR_TIMEOUT_MS }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['operator'] }),
  })
}
