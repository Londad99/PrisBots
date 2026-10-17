/** Espejo de server/src/routes/replies.ts y server/src/db/inbox.ts. */

export type ReplyClass = 'INTERESADO' | 'PREGUNTA' | 'MAS_ADELANTE' | 'NO_INTERESADO' | 'BAJA' | 'AUTOMATICA' | 'OTRO'

export interface InboxMessage {
  id: number
  fromAddress: string
  fromName: string | null
  subject: string | null
  receivedAt: string
  body: string | null
  kind: 'RESPUESTA' | 'REBOTE' | 'SIN_RELACION'
  channel: 'EMAIL' | 'WHATSAPP' | 'INSTAGRAM'
  draftId: number | null
  leadId: number | null
  business: string | null
  classification: ReplyClass | null
  summary: string | null
  suggestedDate: string | null
  status: 'NUEVA' | 'PROCESADA' | 'REVISAR' | 'ERROR'
  error: string | null
}

export interface RepliesResponse {
  check: { running: boolean; lastCheckAt: string | null; lastNew: number; error: string | null }
  messages: InboxMessage[]
}

export const REPLY_CLASS_META: Record<ReplyClass, { label: string; tone: string }> = {
  INTERESADO: { label: 'Le interesa', tone: 'green' },
  PREGUNTA: { label: 'Pregunta', tone: 'teal' },
  MAS_ADELANTE: { label: 'Más adelante', tone: 'yellow' },
  NO_INTERESADO: { label: 'No le interesa', tone: 'gray' },
  BAJA: { label: 'Pidió la baja', tone: 'red' },
  AUTOMATICA: { label: 'Automática', tone: 'gray' },
  OTRO: { label: 'Otra cosa', tone: 'orange' },
}

/** Opciones para clasificar a mano (sin «Automática»: esa la detecta el sistema). */
export const MANUAL_CLASSES: ReplyClass[] = ['INTERESADO', 'PREGUNTA', 'MAS_ADELANTE', 'NO_INTERESADO', 'BAJA', 'OTRO']
