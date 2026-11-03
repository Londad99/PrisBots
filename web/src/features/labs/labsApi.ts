import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type ApiError } from '@/lib/api'

/** Espejo de server/src/labs/labs.ts y server/src/routes/labs.ts. */

export type NicheState = 'BORRADOR' | 'PROBANDO' | 'CONSTRUIR' | 'DESCARTADO'
export type LabsVerdict = 'SEGUIR' | 'CONSTRUIR' | 'AMPLIAR' | 'DESCARTAR'

export interface Deposit {
  id: string
  business: string
  amountCop: number | null
  date: string
}

export interface NicheReport {
  id: string
  name: string
  category: string
  searchTerms: string[]
  state: NicheState
  dailyQuota: number
  contacted: number
  replied: number
  interested: number
  deposits: Deposit[]
  verdict: LabsVerdict
  goal: number
}

export const NICHE_STATE_META: Record<NicheState, { label: string; tone: string }> = {
  BORRADOR: { label: 'Borrador', tone: 'gray' },
  PROBANDO: { label: 'Probando', tone: 'brand' },
  CONSTRUIR: { label: 'Construir', tone: 'teal' },
  DESCARTADO: { label: 'Descartado', tone: 'red' },
}

export const VERDICT_META: Record<LabsVerdict, { label: string; tone: string; detail: string }> = {
  SEGUIR: { label: 'Seguir probando', tone: 'blue', detail: 'Todavía no llega a la meta de contactados.' },
  CONSTRUIR: { label: 'Construir', tone: 'teal', detail: 'Ya hay 3 anticipos o más: el nicho paga.' },
  AMPLIAR: { label: 'Ampliar a 150', tone: 'yellow', detail: 'Hay 1 o 2 anticipos: el resultado es dudoso, se sigue hasta 150 antes de decidir.' },
  DESCARTAR: { label: 'Descartar', tone: 'red', detail: 'Se llegó a la meta sin suficientes anticipos: prueba otro nicho u otra oferta.' },
}

export type NicheLeadStage = 'POR_INVESTIGAR' | 'POR_REDACTAR' | 'PARA_ENVIAR' | 'APLAZADO' | 'ENVIADO' | 'RESPONDIO' | 'INTERESADO' | 'DUDOSO' | 'DESCARTADO'

export interface NicheLead {
  leadId: number
  business: string
  city: string | null
  importedAt: string
  stage: NicheLeadStage
  sentAt: string | null
}

/** En el orden del recorrido: de recién importado a interesado; dudosos y descartados al final. */
export const NICHE_LEAD_STAGE_META: Record<NicheLeadStage, { label: string; tone: string }> = {
  POR_INVESTIGAR: { label: 'Por investigar', tone: 'gray' },
  POR_REDACTAR: { label: 'Por redactar', tone: 'blue' },
  PARA_ENVIAR: { label: 'Para enviar', tone: 'brand' },
  APLAZADO: { label: 'Aplazado', tone: 'orange' },
  ENVIADO: { label: 'Enviado', tone: 'teal' },
  RESPONDIO: { label: 'Respondió', tone: 'cyan' },
  INTERESADO: { label: 'Interesado', tone: 'green' },
  DUDOSO: { label: 'Dudoso', tone: 'yellow' },
  DESCARTADO: { label: 'Descartado', tone: 'red' },
}

export function useNicheLeads(nicheId: string) {
  return useQuery<NicheLead[], ApiError>({ queryKey: ['labs', nicheId, 'leads'], queryFn: () => api.get<NicheLead[]>(`/labs/${nicheId}/leads`) })
}

export function useLabs() {
  return useQuery<NicheReport[], ApiError>({ queryKey: ['labs'], queryFn: () => api.get<NicheReport[]>('/labs') })
}

function useLabsMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation<TResult, ApiError, TInput>({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['labs'] })
      void queryClient.invalidateQueries({ queryKey: ['packages'] })
    },
  })
}

export const useAddDeposit = () =>
  useLabsMutation<{ nicheId: string; deposit: Omit<Deposit, 'id'> }, Deposit>(({ nicheId, deposit }) => api.post<Deposit>(`/labs/${nicheId}/deposits`, deposit))
export const useRemoveDeposit = () =>
  useLabsMutation<{ nicheId: string; depositId: string }, { ok: boolean }>(({ nicheId, depositId }) => api.post<{ ok: boolean }>(`/labs/${nicheId}/deposits/${depositId}/remove`))
export const useSetNicheState = () =>
  useLabsMutation<{ nicheId: string; state: NicheState }, { ok: boolean }>(({ nicheId, state }) => api.put<{ ok: boolean }>(`/labs/${nicheId}/state`, { state }))
