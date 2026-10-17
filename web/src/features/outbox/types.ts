/** Espejo de server/src/routes/outbox.ts y server/src/db/drafts.ts. */
import type { JobState } from '@/components/JobProgress'

export type DraftChannel = 'EMAIL' | 'WHATSAPP' | 'INSTAGRAM'

export interface Review {
  supervisor: 'comercial' | 'marca'
  approved: boolean
  scores: number[]
  comments: string[]
}

export interface AttemptLog {
  attempt: number
  problems: string[]
  correctorChanges: string[]
  correctorSkipped: string | null
}

export interface OutboxDraft {
  id: number
  leadId: number
  business: string
  channel: DraftChannel
  recipient: string
  status: 'EN_CURSO' | 'APROBADO' | 'APLAZADO' | 'ENVIADO' | 'DESCARTADO'
  attempts: number
  packageId: string | null
  strategy: { angle: string; observations: string[]; benefit: string } | null
  subject: string | null
  body: string | null
  signature: string | null
  reviews: Review[]
  history: AttemptLog[]
  updatedAt: string
  sentAt: string | null
  link: string | null
}

export interface OutboxResponse {
  job: JobState
  pendingToCompose: number
  ready: OutboxDraft[]
  inProgress: OutboxDraft[]
  postponed: OutboxDraft[]
  sentRecently: OutboxDraft[]
}

export const CHANNEL_META: Record<DraftChannel, { label: string; tone: string }> = {
  EMAIL: { label: 'Correo', tone: 'brand' },
  WHATSAPP: { label: 'WhatsApp', tone: 'teal' },
  INSTAGRAM: { label: 'Instagram', tone: 'grape' },
}
