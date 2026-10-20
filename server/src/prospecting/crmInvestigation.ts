import { crm } from '../crm/crmClient.js'
import type { CrmLead, CrmPage, OpportunityLevel, OrderChannel } from '../crm/types.js'

/** «Investigar» del CRM visto por el bot (fase 7b): análisis del enlace, datos encontrados e investigación. */

export type LinkKind = 'WEB_PROPIA' | 'DOCUMENTO' | 'ENLACE_BIO' | 'RED_SOCIAL' | 'WHATSAPP' | 'PLATAFORMA'
export type ContactField = 'WEBSITE' | 'EMAIL' | 'PHONE' | 'WHATSAPP' | 'INSTAGRAM' | 'FACEBOOK' | 'TIKTOK' | 'LINKEDIN'

export interface WebsiteAnalysis {
  requestedUrl: string | null
  linkKind: LinkKind | null
  finalUrl: string | null
  reachable: boolean
  https: boolean | null
  responsive: boolean | null
  pageTitle: string | null
  platform: string | null
  performanceScore: number | null
  seoScore: number | null
  copyrightYear: number | null
  found: {
    email: string | null
    phone: string | null
    whatsapp: string | null
    instagram: string | null
    facebook: string | null
    tiktok: string | null
    linkedin: string | null
    bySearch: boolean
  }
  findings: Array<{ code: string; severity: string; message: string }>
  opportunityLevel: OpportunityLevel
}

/** Lo que espera POST /api/leads/{id}/research. */
export interface ResearchRequest {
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
  researchedAt: null
}

export type DiscardReason = 'YA_TIENE_BUENA_WEB' | 'CERRADO' | 'NO_ES_DEL_RUBRO' | 'SIN_DATOS_DE_CONTACTO' | 'DUPLICADO' | 'OTRO'

export const getLead = (leadId: number) => crm.get<CrmLead>(`/api/leads/${leadId}`)

/** Los negocios del bot que siguen en Nuevo sin investigar, del más antiguo al más nuevo. */
export async function pendingBotLeads(ownerId: number, size = 50): Promise<CrmLead[]> {
  const page = await crm.get<CrmPage<CrmLead>>(`/api/leads?ownerId=${ownerId}&status=NUEVO&researched=false&size=${size}&sort=createdAt,asc`)
  return page.content
}

/** Analiza el enlace; si ya había un análisis, lo reutiliza (el CRM pide esperar entre análisis). */
export async function analyzeLead(leadId: number): Promise<WebsiteAnalysis> {
  try {
    return await crm.post<WebsiteAnalysis>(`/api/leads/${leadId}/website-analysis`, {})
  } catch (error) {
    // 422: se analizó hace poco. Vale el que ya está.
    if (error instanceof Error && /analizó hace menos/.test(error.message)) {
      return crm.get<WebsiteAnalysis>(`/api/leads/${leadId}/website-analysis`)
    }
    throw error
  }
}

export const applyContact = (leadId: number, fields: ContactField[]) =>
  crm.post(`/api/leads/${leadId}/website-analysis/apply`, { fields })

export const createResearch = (leadId: number, research: ResearchRequest) => crm.post(`/api/leads/${leadId}/research`, research)

export const changeStatus = (leadId: number, status: 'INVESTIGANDO' | 'LISTO_PARA_CONTACTAR') =>
  crm.patch(`/api/leads/${leadId}/status`, { status })

export const discardLead = (leadId: number, reason: DiscardReason, note: string) =>
  crm.post(`/api/leads/${leadId}/discard`, { reason, note: note.slice(0, 500) })
