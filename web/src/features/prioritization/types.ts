/** Espejo de server/src/routes/prioritization.ts y server/src/db/leadState.ts. */
import type { JobState } from '@/components/JobProgress'

export type LeadStage =
  | 'SIN_CANAL'
  | 'PUNTUADO'
  | 'SELECCIONADO'
  | 'EN_ESPERA'
  | 'EN_REDACCION'
  | 'LISTO_PARA_ENVIAR'
  | 'APLAZADO'
  | 'CONTACTADO'
  | 'DESCARTADO'
  | 'RESPONDIO'
  | 'MAS_ADELANTE'
  | 'NO_INTERESADO'
  | 'BAJA'
  | 'REBOTADO'
  | 'SEGUIMIENTO_PENDIENTE'
  | 'SIN_RESPUESTA'
  | 'POR_RESPONDER'
export type Channel = 'EMAIL' | 'WHATSAPP' | 'INSTAGRAM' | 'NONE'

export interface LeadState {
  leadId: number
  businessName: string
  stage: LeadStage
  channel: Channel
  valueScore: number | null
  valueReason: string | null
  likelyPackage: string | null
  responseScore: number | null
  responseReason: string | null
  priorityScore: number | null
  scoredAt: string | null
  updatedAt: string
}

export interface PrioritizationResponse {
  job: JobState
  quotas: { email: number; assisted: number }
  packages: Record<string, string>
  packagesError: string | null
  leads: LeadState[]
}

export const STAGE_META: Record<LeadStage, { label: string; tone: string }> = {
  SELECCIONADO: { label: 'Para hoy', tone: 'green' },
  EN_ESPERA: { label: 'En espera', tone: 'gray' },
  PUNTUADO: { label: 'Puntuado', tone: 'blue' },
  SIN_CANAL: { label: 'Sin canal', tone: 'red' },
  EN_REDACCION: { label: 'Redactando', tone: 'yellow' },
  LISTO_PARA_ENVIAR: { label: 'Para enviar', tone: 'teal' },
  APLAZADO: { label: 'Aplazado', tone: 'orange' },
  CONTACTADO: { label: 'Contactado', tone: 'brand' },
  DESCARTADO: { label: 'No contactar', tone: 'gray' },
  RESPONDIO: { label: 'Respondió', tone: 'green' },
  MAS_ADELANTE: { label: 'Más adelante', tone: 'yellow' },
  NO_INTERESADO: { label: 'No le interesa', tone: 'gray' },
  BAJA: { label: 'Pidió la baja', tone: 'red' },
  REBOTADO: { label: 'Correo rebotó', tone: 'red' },
  SEGUIMIENTO_PENDIENTE: { label: 'Toca seguimiento', tone: 'blue' },
  SIN_RESPUESTA: { label: 'Sin respuesta', tone: 'gray' },
  POR_RESPONDER: { label: 'Por responder', tone: 'teal' },
}

export const CHANNEL_META: Record<Channel, { label: string; tone: string }> = {
  EMAIL: { label: 'Correo', tone: 'brand' },
  WHATSAPP: { label: 'WhatsApp', tone: 'teal' },
  INSTAGRAM: { label: 'Instagram', tone: 'grape' },
  NONE: { label: 'Ninguno', tone: 'gray' },
}
