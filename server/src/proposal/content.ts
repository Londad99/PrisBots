import type { Strategy } from '../agents/strategist.js'
import type { MarketFact } from '../content/content.js'
import type { ServicePackage } from '../packages/packages.js'
import { ownerObservations } from './observations.js'

/**
 * Contenido de la propuesta (imagen y PDF). Se arma en código con lo que ya decidieron
 * el estratega y el paquete: no gasta keys. Función pura.
 *
 * - REFRESCO (toque del día 7, a quien no respondió): sin precio.
 * - RESPUESTA (a quien mostró interés): con precio si el paquete lo tiene definido.
 */

export type ProposalVariant = 'REFRESCO' | 'RESPUESTA'

export interface ProposalContent {
  business: string
  title: string
  observations: string[]
  packageName: string
  clientItems: string[]
  benefits: string[]
  fact: { text: string; source: string } | null
  /** null en el refresco: ahí no se habla de precio. */
  price: string | null
  cta: string
  contact: string[]
}

export interface ProposalInput {
  business: string
  strategy: Strategy
  servicePackage: ServicePackage
  fact: MarketFact | null
  variant: ProposalVariant
  website: string
  whatsapp: string | null
}

const MAX_OBSERVATIONS = 2
const MAX_ITEMS = 4
const MAX_BENEFITS = 3

const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

export function priceText(servicePackage: ServicePackage): string {
  const { setupPriceCop, monthlyPriceCop } = servicePackage
  if (setupPriceCop === null && monthlyPriceCop === null) return 'La inversión se define contigo en la consulta inicial gratis.'
  const parts = [
    setupPriceCop !== null ? `Implementación: ${cop.format(setupPriceCop)}` : null,
    monthlyPriceCop !== null ? `Mensualidad: ${cop.format(monthlyPriceCop)}` : null,
  ]
  return parts.filter(Boolean).join(' · ')
}

export function buildProposal(input: ProposalInput): ProposalContent {
  const { servicePackage } = input
  return {
    business: input.business,
    title: `Propuesta para ${input.business}`,
    observations: ownerObservations(input.strategy.observations).slice(0, MAX_OBSERVATIONS),
    packageName: servicePackage.name,
    clientItems: servicePackage.clientItems.slice(0, MAX_ITEMS),
    benefits: (servicePackage.benefits.length > 0 ? servicePackage.benefits : [input.strategy.benefit]).slice(0, MAX_BENEFITS),
    fact: input.fact ? { text: input.fact.corto ?? input.fact.dato, source: input.fact.fuente } : null,
    price: input.variant === 'RESPUESTA' ? priceText(servicePackage) : null,
    cta: 'Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros.',
    contact: [input.website, input.whatsapp ? `WhatsApp ${input.whatsapp}` : null].filter((item): item is string => Boolean(item)),
  }
}

/** Iniciales del negocio para el espacio del logo cuando todavía no hay uno. */
export function initials(business: string): string {
  const words = business.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word))
  return words.slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('') || '?'
}
