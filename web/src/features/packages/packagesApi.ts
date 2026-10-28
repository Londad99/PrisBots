import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type ApiError } from '@/lib/api'

/** Espejo de server/src/routes/packages.ts, server/src/packages/packages.ts y terms.ts. */
export interface ServicePackage {
  id: string
  name: string
  prospect: boolean
  kind: 'paquete' | 'plan-mensual'
  order: number
  setupPriceCop: number | null
  monthlyPriceCop: number | null
  monthlyPriceMaxCop: number | null
  priceNote: string | null
  offer: string | null
  idealFor: string[]
  notRecommendedIf: string[]
  body: string
}

export interface PaymentModality {
  name: string
  whatItIs: string
  conditions: string
}

export interface CommercialTerms {
  modalities: PaymentModality[]
  conditions: string[]
}

export interface PackagesResponse {
  packages: ServicePackage[]
  terms: CommercialTerms
}

export type PackageChanges = Pick<
  ServicePackage,
  'name' | 'setupPriceCop' | 'monthlyPriceCop' | 'monthlyPriceMaxCop' | 'priceNote' | 'offer' | 'idealFor' | 'notRecommendedIf' | 'body'
>

export function usePackages() {
  return useQuery<PackagesResponse, ApiError>({ queryKey: ['packages'], queryFn: () => api.get<PackagesResponse>('/packages') })
}

function usePackagesMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation<TResult, ApiError, TInput>({
    mutationFn,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['packages'] }),
  })
}

export const useSavePackage = () =>
  usePackagesMutation<{ id: string; changes: PackageChanges }, ServicePackage>(({ id, changes }) => api.put<ServicePackage>(`/packages/${id}`, changes))
export const useSaveTerms = () => usePackagesMutation<CommercialTerms, CommercialTerms>((terms) => api.put<CommercialTerms>('/packages/terms', terms))

const COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

export function formatCop(value: number): string {
  return COP.format(value)
}

/** «$1.500.000 pago único», «$150.000 al mes», «$50.000 a $80.000 al mes» o «Se define en la consulta». */
export function priceLabel(pack: Pick<ServicePackage, 'setupPriceCop' | 'monthlyPriceCop' | 'monthlyPriceMaxCop'>): string {
  const monthly = pack.monthlyPriceCop === null
    ? null
    : pack.monthlyPriceMaxCop
      ? `${formatCop(pack.monthlyPriceCop)} a ${formatCop(pack.monthlyPriceMaxCop)} al mes`
      : `${formatCop(pack.monthlyPriceCop)} al mes`
  if (pack.setupPriceCop !== null && monthly) return `${formatCop(pack.setupPriceCop)} de implementación + ${monthly}`
  if (pack.setupPriceCop !== null) return `${formatCop(pack.setupPriceCop)} pago único`
  return monthly ?? 'Se define en la consulta'
}
