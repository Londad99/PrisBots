/**
 * Lectura de correos entrantes: rebotes, respuestas automáticas, texto citado y a qué
 * correo nuestro responden. Funciones puras: se prueban sin IMAP.
 */

export interface InboundEmail {
  fromAddress: string
  subject: string
  text: string
  messageId: string | null
  inReplyTo: string | null
  references: string[]
  /** Cabeceras en minúsculas (auto-submitted, content-type…). */
  headers: Record<string, string>
}

export interface SentEmailRef {
  draftId: number
  leadId: number
  business: string
  recipient: string
  messageId: string | null
}

const BOUNCE_SENDER = /mailer-daemon|postmaster|mail delivery (sub)?system/i
const BOUNCE_SUBJECT = /undeliver|delivery status|returned mail|failure notice|delivery failure|no se pudo entregar|no entregado|rechazad/i
const AUTO_SUBJECT = /respuesta autom[aá]tica|fuera de (la )?oficina|out of office|auto-?reply|automatic reply|vacaciones/i

export function isBounce(email: InboundEmail): boolean {
  const contentType = email.headers['content-type'] ?? ''
  return (
    /report-type=delivery-status/i.test(contentType) ||
    (BOUNCE_SENDER.test(email.fromAddress) && BOUNCE_SUBJECT.test(email.subject)) ||
    (BOUNCE_SENDER.test(email.fromAddress) && /final-recipient/i.test(email.text))
  )
}

/** Respuesta automática: no es una respuesta real y no detiene la secuencia. */
export function isAutoReply(email: InboundEmail): boolean {
  const autoSubmitted = (email.headers['auto-submitted'] ?? 'no').toLowerCase()
  return (
    (autoSubmitted !== 'no' && autoSubmitted !== '') ||
    'x-autoreply' in email.headers ||
    'x-autorespond' in email.headers ||
    AUTO_SUBJECT.test(email.subject)
  )
}

/** Destinatario que falló en un rebote: "Final-Recipient: rfc822; x@y" o el primero de nuestros envíos que aparezca. */
export function bouncedRecipient(email: InboundEmail, sent: SentEmailRef[]): string | null {
  const explicit = email.text.match(/(?:final|original)-recipient:\s*(?:rfc822;)?\s*<?([^\s<>;]+@[^\s<>;]+)>?/i)?.[1]
  if (explicit) return explicit.toLowerCase()
  const text = email.text.toLowerCase()
  return sent.find((ref) => text.includes(ref.recipient.toLowerCase()))?.recipient ?? null
}

/** Quita el mensaje citado y la firma de cortesía del móvil: queda solo lo que escribió la persona. */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const cut = lines.findIndex(
    (line) =>
      /^\s*>/.test(line) ||
      /^\s*(el|on)\s.+(escribi[oó]|wrote):\s*$/i.test(line) ||
      /^-{2,}\s*(mensaje original|original message)/i.test(line) ||
      /^\s*(de|from):\s.+@/i.test(line) ||
      /^(enviado desde|sent from) mi /i.test(line.trim()),
  )
  return (cut === -1 ? lines : lines.slice(0, cut)).join('\n').trim()
}

const normalizeId = (id: string) => id.trim().replace(/^<|>$/g, '').toLowerCase()

/** El correo nuestro al que responde: por el hilo (In-Reply-To / References) o, si no, por el remitente. */
export function matchSentEmail(email: InboundEmail, sent: SentEmailRef[]): SentEmailRef | null {
  const threadIds = new Set([email.inReplyTo, ...email.references].filter((id): id is string => Boolean(id)).map(normalizeId))
  const byThread = sent.find((ref) => ref.messageId && threadIds.has(normalizeId(ref.messageId)))
  if (byThread) return byThread
  const from = email.fromAddress.toLowerCase()
  return sent.find((ref) => ref.recipient.toLowerCase() === from) ?? null
}
