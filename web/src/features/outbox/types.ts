/** Espejo de server/src/routes/outbox.ts y server/src/db/drafts.ts. */
import type { JobState } from '@/components/JobProgress'

export type DraftChannel = 'EMAIL' | 'WHATSAPP' | 'INSTAGRAM'

export interface Review {
  /** «comercial» y «marca» quedan en los mensajes redactados antes del revisor único. */
  supervisor: 'revisor' | 'comercial' | 'marca'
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
  status: 'EN_CURSO' | 'APROBADO' | 'PROGRAMADO' | 'APLAZADO' | 'ENVIADO' | 'DESCARTADO'
  attempts: number
  packageId: string | null
  strategy: { angleId?: string; angle: string; observations: string[]; benefit: string; variant?: 'A' | 'B' | 'C' } | null
  subject: string | null
  body: string | null
  signature: string | null
  reviews: Review[]
  history: AttemptLog[]
  updatedAt: string
  sentAt: string | null
  sendAfter: string | null
  error: string | null
  /** 0 = primer mensaje; 1 a 3 = toques de seguimiento. */
  touch: number
  /** RESPUESTA: contesta a quien mostró interés, con la propuesta y el precio. */
  kind: 'CONTACTO' | 'RESPUESTA'
  inboxId: number | null
  /** Versión de la guía con la que se redactó. */
  textVersion: number
  link: string | null
  theirMessage: string | null
  /** Hay logo del negocio: el primer mensaje por chat lleva su tarjeta. */
  hasLogo: boolean
  /** La revisión final lo retuvo: no sale ni se le pasa a la operadora. */
  held: string | null
  /** Retenido porque el contacto no parece del negocio. */
  recipientDoubt: boolean
  /** Instagram enviado sin respuesta: se puede marcar «No lo ha visto». */
  canMarkNotSeen: boolean
}

/** Respuestas a cada alternativa del primer mensaje; ANTERIOR es el mensaje largo de antes. */
export interface VariantResult {
  id: 'A' | 'B' | 'C' | 'ANTERIOR'
  label: string
  active: boolean
  sent: number
  replied: number
  interested: number
}

export interface OutboxResponse {
  job: JobState
  pendingToCompose: number
  ready: OutboxDraft[]
  scheduled: OutboxDraft[]
  inProgress: OutboxDraft[]
  postponed: OutboxDraft[]
  sentRecently: OutboxDraft[]
  dryRun: boolean
  /** Mensajes retirados por la versión nueva de la guía que el piloto está rehaciendo. */
  retiredForRedraft: number
  /** Freno por rebotes: los correos en frío no salen hasta que lo reanudes. */
  coldEmailPause: { reason: string; since: string } | null
}

/** Mismo prefijo que server/src/execution/markSent.ts. */
export const CRM_PENDING_PREFIX = 'Falta registrar en el CRM: '

/** Fecha y hora en Colombia, para mostrar cuándo sale un correo programado. */
export function formatColombia(iso: string): string {
  return new Date(iso).toLocaleString('es-CO', {
    timeZone: 'America/Bogota', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  })
}

/** A quién va, como lo buscarías: «@usuario», «+57 300 123 4567» o el correo. Igual que en el PDF del operador. */
export function targetLabel(draft: Pick<OutboxDraft, 'channel' | 'recipient'>): string {
  if (draft.channel === 'INSTAGRAM') return `@${draft.recipient}`
  const mobile = draft.recipient.match(/^57(\d{3})(\d{3})(\d{4})$/)
  return draft.channel === 'WHATSAPP' && mobile ? `+57 ${mobile[1]} ${mobile[2]} ${mobile[3]}` : draft.recipient
}

export const CHANNEL_META: Record<DraftChannel, { label: string; tone: string }> = {
  EMAIL: { label: 'Correo', tone: 'brand' },
  WHATSAPP: { label: 'WhatsApp', tone: 'teal' },
  INSTAGRAM: { label: 'Instagram', tone: 'grape' },
}
