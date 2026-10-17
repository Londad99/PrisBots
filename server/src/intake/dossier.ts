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
  readySince: string
  research: DossierResearch | null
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
