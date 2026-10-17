/** Espejo de los DTO del CRM que usa PrisBots. */

export type CrmRole = 'ADMIN' | 'OPERATOR'

export interface CrmUser {
  id: number
  name: string
  email: string
  role: CrmRole
  status: string
}

export interface CrmLoginResponse {
  accessToken: string
  tokenType: string
  expiresAt: string
  user: CrmUser
}

/** Formato único de error del CRM. */
export interface CrmErrorBody {
  status?: number
  message?: string
  fieldErrors?: Record<string, string>
}

export interface NamedRef {
  id: number
  name: string
}

export interface CrmPage<T> {
  content: T[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export type LeadPriority = 'BAJA' | 'MEDIA' | 'ALTA'
export type OpportunityLevel = 'BAJO' | 'MEDIO' | 'ALTO'
export type OrderChannel = 'PEDIDOS' | 'ORDENES' | 'CITAS' | 'RESERVAS' | 'DELIVERY' | 'OTRO'
export type InteractionType = 'EMAIL' | 'WHATSAPP' | 'LLAMADA' | 'REUNION' | 'INSTAGRAM' | 'OTRO'

export interface CrmLeadSummary {
  id: number
  businessName: string
  category: NamedRef | null
  countryCode: string | null
  city: string | null
  status: string
  statusChangedAt: string
  priority: LeadPriority | null
  owner: NamedRef | null
}

export interface CrmLead extends CrmLeadSummary {
  address: string | null
  website: string | null
  instagram: string | null
  facebook: string | null
  tiktok: string | null
  linkedin: string | null
  email: string | null
  phone: string | null
  whatsapp: string | null
  contactName: string | null
  contactPosition: string | null
  description: string | null
  notes: string | null
}

export interface CrmResearch {
  id: number
  leadId: number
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
  researcher: NamedRef | null
}

export interface CrmReviewItem {
  lead: CrmLeadSummary
  latestResearch: CrmResearch | null
}

export interface CrmInteraction {
  id: number
  type: InteractionType
  occurredAt: string
  subject: string | null
}
