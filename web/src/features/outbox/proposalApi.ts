import { useMutation } from '@tanstack/react-query'
import { api, type ApiError } from '@/lib/api'

/** Logo del negocio para la imagen de la propuesta. Cada cambio sube la versión y recarga la imagen. */

export const proposalImageUrl = (draftId: number, version: number) => `/api/proposal/drafts/${draftId}/image?v=${version}`

function useLogoMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  return useMutation<unknown, ApiError, TInput>({ mutationFn })
}

export const useUploadLogo = () =>
  useLogoMutation<{ leadId: number; dataUrl: string }>(({ leadId, dataUrl }) => api.post(`/proposal/logos/${leadId}`, { dataUrl }))
export const useFindLogo = () => useLogoMutation<number>((leadId) => api.post(`/proposal/logos/${leadId}/auto`))
export const useRemoveLogo = () => useLogoMutation<number>((leadId) => api.post(`/proposal/logos/${leadId}/remove`))
