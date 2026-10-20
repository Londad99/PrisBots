import type { CrmLead, CrmResearch, LeadPriority, OpportunityLevel, OrderChannel } from '../crm/types.js'
import { cleanFacebook, instagramHandle, instagramUrl, isRealWebsite } from './links.js'

/**
 * Ficha normalizada de un negocio: lo que reciben los agentes.
 * Solo datos útiles para vender; los campos vacíos quedan en null.
 */
export interface Dossier {
  id: number
  businessName: string
  category: string | null
  city: string | null
  countryCode: string | null
  address: string | null
  website: string | null
  socials: {
    instagram: string | null
    instagramHandle: string | null
    facebook: string | null
    tiktok: string | null
    linkedin: string | null
  }
  email: string | null
  emailKind: EmailKind | null
  phone: string | null
  whatsapp: string | null
  contactName: string | null
  contactPosition: string | null
  description: string | null
  notes: string | null
  priority: LeadPriority | null
  /** Valoración y reseñas de Google Maps (de la importación de Prospectar). */
  googleMaps: GoogleMapsPresence
  readySince: string
  research: DossierResearch | null
}

/**
 * FUERTE: ya le va bien (no se le vende Maps) · EN_CAMINO: buena nota, pocas reseñas (crecer en
 * reseñas) · BAJO: le falta presencia · NOTA_BAJA: menos de 4★ (no se menciona la nota) · null: sin datos.
 */
export type GoogleMapsLevel = 'FUERTE' | 'EN_CAMINO' | 'BAJO' | 'NOTA_BAJA'

export interface GoogleMapsPresence {
  rating: number | null
  reviews: number | null
  level: GoogleMapsLevel | null
  /** Ya le va bien en Google Maps: venderle visibilidad ahí no tiene sentido. */
  strong: boolean
}

/** Desde 4 estrellas: buena nota. Con 100 reseñas ya le va bien; desde 20, va bien encaminado. */
export const STRONG_MAPS = { rating: 4, reviews: 100 }
export const ON_TRACK_MIN_REVIEWS = 20

export function mapsLevel(rating: number | null, reviews: number | null): GoogleMapsLevel | null {
  if (rating === null) return null
  if (rating < STRONG_MAPS.rating) return 'NOTA_BAJA'
  if (reviews !== null && reviews >= STRONG_MAPS.reviews) return 'FUERTE'
  if (reviews !== null && reviews >= ON_TRACK_MIN_REVIEWS) return 'EN_CAMINO'
  return 'BAJO'
}

/** «Valoración: 4.5 (539 reseñas)», como lo escribe la importación de Google Maps del CRM. */
export function parseGoogleMaps(text: string | null): GoogleMapsPresence {
  const match = text?.match(/Valoraci[oó]n:\s*([\d.,]+)(?:\s*\((\d+)\s*reseñas?\))?/i)
  const rating = match?.[1] ? Number(match[1].replace(',', '.')) : null
  const reviews = match?.[2] ? Number(match[2]) : null
  const validRating = Number.isFinite(rating) ? rating : null
  const level = mapsLevel(validRating, reviews)
  return { rating: validRating, reviews, level, strong: level === 'FUERTE' }
}

export interface DossierResearch {
  hasWebsite: boolean | null
  websiteUrl: string | null
  websiteStrengths: string | null
  websiteWeaknesses: string | null
  orderChannels: OrderChannel[]
  orderChannelNotes: string | null
  problems: string | null
  opportunities: string | null
  suggestedSolution: string | null
  observations: string | null
  opportunityLevel: OpportunityLevel
  researchedAt: string
  researcher: string | null
}

/** Un buzón genérico (info@, contacto@…) responde menos que uno personal: es una señal para el ranking. */
export type EmailKind = 'PERSONAL' | 'GENERICO'

const GENERIC_MAILBOXES = new Set([
  'info', 'informacion', 'contacto', 'contact', 'ventas', 'sales', 'hola', 'hello', 'admin',
  'administracion', 'servicio', 'servicioalcliente', 'atencion', 'atencionalcliente', 'pedidos',
  'reservas', 'gerencia', 'comercial', 'soporte', 'support', 'office', 'oficina', 'notificaciones',
])

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function normalizeEmail(raw: string | null): string | null {
  const email = clean(raw)?.toLowerCase() ?? null
  return email && EMAIL_PATTERN.test(email) ? email : null
}

export function emailKind(email: string): EmailKind {
  const local = (email.split('@')[0] ?? '').replace(/[._-]/g, '')
  return GENERIC_MAILBOXES.has(local) ? 'GENERICO' : 'PERSONAL'
}

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

export function buildDossier(lead: CrmLead, research: CrmResearch | null): Dossier {
  const email = normalizeEmail(lead.email)
  // A veces el Instagram está en el campo "Web".
  const handle = instagramHandle(lead.instagram) ?? instagramHandle(lead.website)
  return {
    id: lead.id,
    businessName: lead.businessName.trim(),
    category: clean(lead.category?.name),
    city: clean(lead.city),
    countryCode: clean(lead.countryCode)?.toUpperCase() ?? null,
    address: clean(lead.address),
    website: isRealWebsite(lead.website) ? clean(lead.website) : null,
    socials: {
      instagram: handle ? instagramUrl(handle) : null,
      instagramHandle: handle,
      facebook: cleanFacebook(lead.facebook),
      tiktok: clean(lead.tiktok),
      linkedin: clean(lead.linkedin),
    },
    email,
    emailKind: email ? emailKind(email) : null,
    phone: clean(lead.phone),
    whatsapp: clean(lead.whatsapp),
    contactName: clean(lead.contactName),
    contactPosition: clean(lead.contactPosition),
    description: clean(lead.description),
    notes: clean(lead.notes),
    priority: lead.priority,
    googleMaps: parseGoogleMaps([lead.notes, lead.description].filter(Boolean).join('\n')),
    readySince: lead.statusChangedAt,
    research: research && {
      hasWebsite: research.hasWebsite,
      websiteUrl: clean(research.websiteUrl),
      websiteStrengths: clean(research.websiteStrengths),
      websiteWeaknesses: clean(research.websiteWeaknesses),
      orderChannels: research.orderChannels,
      orderChannelNotes: clean(research.orderChannelNotes),
      problems: clean(research.problems),
      opportunities: clean(research.opportunities),
      suggestedSolution: clean(research.suggestedSolution),
      observations: clean(research.observations),
      opportunityLevel: research.opportunityLevel,
      researchedAt: research.researchedAt,
      researcher: clean(research.researcher?.name),
    },
  }
}
