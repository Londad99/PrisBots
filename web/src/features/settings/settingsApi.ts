import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type ApiError } from '@/lib/api'
import type { SettingsUpdate, SettingsView } from './types'

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<SettingsView>('/settings'),
  })
}

export function useSendTestEmail() {
  return useMutation<{ message: string }, ApiError, string>({
    mutationFn: (to) => api.post<{ message: string }>('/mail/test', { to }),
  })
}

export function useUpdateSettings() {
  const queryClient = useQueryClient()
  return useMutation<SettingsView, ApiError, SettingsUpdate>({
    mutationFn: (changes) => api.put<SettingsView>('/settings', changes),
    onSuccess: (settings) => {
      queryClient.setQueryData(['settings'], settings)
      void queryClient.invalidateQueries({ queryKey: ['status'] })
    },
  })
}
