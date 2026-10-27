import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type ApiError } from '@/lib/api'

/** Espejo de server/src/routes/access.ts. */
export type Access =
  | { role: 'admin'; operatorUrl: string | null; operatorPinSet: boolean }
  | { role: 'operator'; unlocked: boolean }

export function useAccess() {
  return useQuery({ queryKey: ['access'], queryFn: () => api.get<Access>('/access'), staleTime: Infinity })
}

function useAccessMutation<TInput>(path: string, body: (input: TInput) => unknown) {
  const queryClient = useQueryClient()
  return useMutation<{ ok: boolean }, ApiError, TInput>({
    mutationFn: (input) => api.post<{ ok: boolean }>(path, body(input)),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['operator'] })
      void queryClient.invalidateQueries({ queryKey: ['access'] })
    },
  })
}

export const useUnlock = () => useAccessMutation<string>('/access/unlock', (pin) => ({ pin }))
export const useLock = () => useAccessMutation<void>('/access/lock', () => ({}))
