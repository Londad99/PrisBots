import type { ReplyClass } from '@/features/replies/types'

/**
 * Las conversaciones del asistente, guardadas en el navegador de la operadora: sobreviven a recargar
 * la página y se pueden volver a abrir. Solo viven en ese navegador; no van al servidor.
 */

/** Con qué negocio y qué pegó Ana: para registrar su respuesta con un botón. */
export interface RegisterTarget {
  draftId: number
  business: string
  note: string
}

export type ChatMessage =
  | { role: 'ana'; text: string }
  /** `registered`: ya se anotó con esa clasificación; el botón no vuelve a aparecer. */
  | { role: 'assistant'; text: string; suggested: ReplyClass | null; register: RegisterTarget | null; registered?: ReplyClass }

export interface Conversation {
  id: string
  /** La conversación en su OpenCode; null si todavía no empezó. */
  sessionId: string | null
  draftId: string | null
  messages: ChatMessage[]
  updatedAt: string
}

interface Saved {
  current: Conversation
  history: Conversation[]
}

const STORAGE_KEY = 'prisbots:asistente:conversaciones'
/** Cuántas conversaciones anteriores se guardan. */
const HISTORY_LIMIT = 30

export function emptyConversation(): Conversation {
  return { id: `${Date.now()}`, sessionId: null, draftId: null, messages: [], updatedAt: new Date().toISOString() }
}

export function loadConversations(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Saved | null
    if (saved?.current && Array.isArray(saved.history)) return saved
  } catch {
    // Datos dañados o sin almacenamiento: se empieza de cero.
  }
  return { current: emptyConversation(), history: [] }
}

export function saveConversations(saved: Saved): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ current: saved.current, history: saved.history.slice(0, HISTORY_LIMIT) }))
  } catch {
    // Sin almacenamiento: la conversación vive solo mientras la pestaña esté abierta.
  }
}

/** Cómo se llama en la lista: el negocio, o el comienzo de lo que preguntó. */
export function conversationTitle(conversation: Conversation): string {
  const answer = conversation.messages.find((message) => message.role === 'assistant' && message.register)
  if (answer?.role === 'assistant' && answer.register) return answer.register.business
  const first = conversation.messages.find((message) => message.role === 'ana')?.text ?? 'Sin mensajes'
  return first.length > 50 ? `${first.slice(0, 50)}…` : first
}
