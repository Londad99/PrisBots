import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

export interface StepLog {
  step: string
  summary: string
  ok: boolean
}

/** Lo gastado por una key de Groq en las últimas 24 h (lo cuenta PrisBots, no gasta tokens). */
export interface KeyUsage {
  key: string
  used: number
  limit: number
  reviewerUsed: number
  exhausted: boolean
}

export interface AutopilotState {
  enabled: boolean
  intervalMinutes: number
  running: boolean
  current: string | null
  nextRunAt: string | null
  groqPausedUntil: string | null
  groqUsage: KeyUsage[]
  lastCycle: { startedAt: string; finishedAt: string | null; steps: StepLog[] } | null
}

export function useAutopilot() {
  return useQuery({
    queryKey: ['autopilot'],
    queryFn: () => api.get<AutopilotState>('/autopilot'),
    refetchInterval: (current) => (current.state.data?.running ? 3_000 : 30_000),
  })
}

export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })

/** Qué hará el piloto con la redacción, en una frase para «Para enviar». */
export function draftingStatus(state: AutopilotState): string {
  if (state.running) return `El piloto automático está trabajando ahora (${state.current ?? '…'}).`
  if (state.groqPausedUntil) return `El piloto automático redacta solo; ahora espera a que vuelva el cupo de Groq (a las ${clockTime(state.groqPausedUntil)})`
  return state.nextRunAt
    ? `El piloto automático los redacta solo (próxima vuelta: ${clockTime(state.nextRunAt)})`
    : 'El piloto automático los redacta solo en su próxima vuelta.'
}
