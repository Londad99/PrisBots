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
  /** Formas de pago o niveles; vacío = solo el precio de arriba. */
  options: PackageOption[]
  extras: PackageExtra[]
  idealFor: string[]
  notRecommendedIf: string[]
  body: string
  /** Prismond Labs: su prueba se ve en la pestaña «Labs». */
  niche: { category: string; state: string } | null
}

export interface PackageOption {
  name: string
  setupPriceCop: number | null
  monthlyPriceCop: number | null
  minMonths: number | null
  detail: string
}

export interface PackageExtra {
  name: string
  priceCop: number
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
  'name' | 'setupPriceCop' | 'monthlyPriceCop' | 'monthlyPriceMaxCop' | 'priceNote' | 'offer' | 'options' | 'extras' | 'idealFor' | 'notRecommendedIf' | 'body'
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

/** «$1.500.000», «$130.000 al mes (mínimo 12 meses)» o «$X + $Y al mes». */
export function optionPriceLabel(option: PackageOption): string {
  const monthly = option.monthlyPriceCop !== null
    ? `${formatCop(option.monthlyPriceCop)} al mes${option.minMonths ? ` (mínimo ${option.minMonths} meses)` : ''}`
    : null
  return [option.setupPriceCop !== null ? formatCop(option.setupPriceCop) : null, monthly].filter(Boolean).join(' + ')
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
