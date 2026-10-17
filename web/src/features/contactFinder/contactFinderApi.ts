import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { api, type ApiError } from '@/lib/api'
import type { JobState } from '@/components/JobProgress'
import type { ContactFinderResponse } from './types'

const POLL_MS = 2_000

/** Mientras la búsqueda corre, se consulta el progreso; al terminar, se recarga el receptor. */
export function useContactFinder() {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['contact-finder'],
    queryFn: () => api.get<ContactFinderResponse>('/contact-finder'),
    refetchInterval: (current) => (current.state.data?.job.running ? POLL_MS : false),
  })

  const running = query.data?.job.running ?? false
  const wasRunning = useRef(running)
  useEffect(() => {
    if (wasRunning.current && !running) void queryClient.invalidateQueries({ queryKey: ['intake'] })
    wasRunning.current = running
  }, [running, queryClient])

  return query
}

export function useStartContactFinder() {
  const queryClient = useQueryClient()
  return useMutation<JobState, ApiError, { retryNotFound: boolean }>({
    mutationFn: (options) => api.post<JobState>('/contact-finder/run', options),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['contact-finder'] }),
  })
}
