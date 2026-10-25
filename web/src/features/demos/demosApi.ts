import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type ApiError } from '@/lib/api'

/** Espejo de server/src/demos/demoJob.ts y server/src/routes/demos.ts. */
export type DemoStatus = 'CREANDO' | 'INSTALANDO' | 'OPENCODE' | 'LISTA' | 'ERROR'

export interface Demo {
  id: string
  leadId: number
  business: string
  dir: string
  status: DemoStatus
  startedAt: string
  finishedAt: string | null
  error: string | null
}

export interface DemosResponse {
  demos: Demo[]
  candidates: Array<{ leadId: number; business: string; replied: boolean }>
}

export const DEMO_STATUS_META: Record<DemoStatus, { label: string; tone: string }> = {
  CREANDO: { label: 'Creando el proyecto', tone: 'blue' },
  INSTALANDO: { label: 'Instalando dependencias', tone: 'blue' },
  OPENCODE: { label: 'OpenCode la está armando', tone: 'brand' },
  LISTA: { label: 'Lista', tone: 'green' },
  ERROR: { label: 'Falló', tone: 'red' },
}

const POLL_MS = 5_000
const running = (demo: Demo) => demo.status !== 'LISTA' && demo.status !== 'ERROR'

export const useDemos = () =>
  useQuery<DemosResponse, ApiError>({
    queryKey: ['demos'],
    queryFn: () => api.get<DemosResponse>('/demos'),
    refetchInterval: (current) => (current.state.data?.demos.some(running) ? POLL_MS : false),
  })

export const useLogoColors = (leadId: number | null) =>
  useQuery<{ hasLogo: boolean; colors: string[] }, ApiError>({
    queryKey: ['demos', 'colors', leadId],
    queryFn: () => api.get(`/demos/colors/${leadId}`),
    enabled: leadId !== null,
  })

export function useStartDemo() {
  const queryClient = useQueryClient()
  return useMutation<Demo, ApiError, { leadId: number; colors: string[] }>({
    mutationFn: (input) => api.post<Demo>('/demos', input),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['demos'] }),
  })
}
