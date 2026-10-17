/** Espejo de server/src/routes/intake.ts. */

export type IntakeLane = 'LISTO' | 'SIN_CORREO' | 'EXCLUIDO'
export type OpportunityLevel = 'BAJO' | 'MEDIO' | 'ALTO'
export type EmailKind = 'PERSONAL' | 'GENERICO'

export interface IntakeItem {
  id: number
  businessName: string
  category: string | null
  city: string | null
  priority: 'BAJA' | 'MEDIA' | 'ALTA' | null
  opportunityLevel: OpportunityLevel | null
  emailKind: EmailKind | null
  readySince: string
  lane: IntakeLane
  reasons: string[]
  markdown: string
}

export interface IntakeResponse {
  fetchedAt: string
  counts: Record<IntakeLane, number> & { total: number }
  items: IntakeItem[]
  batch: { toon: string; toonTokens: number; jsonTokens: number }
}

export const LANE_META: Record<IntakeLane, { label: string; tone: string; description: string }> = {
  LISTO: { label: 'Listo', tone: 'green', description: 'Pasa a la priorización' },
  SIN_CORREO: { label: 'Sin correo', tone: 'yellow', description: 'Se guarda aparte' },
  EXCLUIDO: { label: 'Excluido', tone: 'gray', description: 'No se contacta' },
}

export const OPPORTUNITY_META: Record<OpportunityLevel, { label: string; tone: string }> = {
  ALTO: { label: 'Alta', tone: 'brand' },
  MEDIO: { label: 'Media', tone: 'blue' },
  BAJO: { label: 'Baja', tone: 'gray' },
}

export const EMAIL_KIND_LABEL: Record<EmailKind, string> = {
  PERSONAL: 'Personal',
  GENERICO: 'Genérico',
}
