import { getValue, setValue } from '../db/inbox.js'

/**
 * «Mándanos la propuesta a mercadeo@…»: el negocio contesta por Instagram o WhatsApp pero pide la
 * propuesta por correo. La respuesta se redacta entonces como correo, a esa dirección, con el PDF.
 * Lo dice la operadora (campo del formulario) o se saca del texto que pegó.
 */

export interface ReplyContact {
  channel: 'EMAIL'
  recipient: string
}

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i
const key = (leadId: number) => `reply_contact:${leadId}`

/** El primer correo que aparece en lo que dijo, salvo los nuestros. */
export function emailIn(text: string | null | undefined, ownDomain = 'prismond.com'): string | null {
  const found = text?.match(new RegExp(EMAIL.source, 'gi')) ?? []
  return found.map((email) => email.toLowerCase()).find((email) => !email.endsWith(`@${ownDomain}`)) ?? null
}

export const isEmail = (value: string) => new RegExp(`^${EMAIL.source}$`, 'i').test(value.trim())

export function saveReplyContact(leadId: number, recipient: string): void {
  const contact: ReplyContact = { channel: 'EMAIL', recipient: recipient.trim().toLowerCase() }
  setValue(key(leadId), JSON.stringify(contact))
}

export function replyContactFor(leadId: number): ReplyContact | null {
  try {
    const saved = JSON.parse(getValue(key(leadId)) ?? 'null') as Partial<ReplyContact> | null
    return saved?.channel === 'EMAIL' && typeof saved.recipient === 'string' && isEmail(saved.recipient) ? { channel: 'EMAIL', recipient: saved.recipient } : null
  } catch {
    return null
  }
}
