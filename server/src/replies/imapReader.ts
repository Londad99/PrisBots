import { ImapFlow } from 'imapflow'
import { simpleParser, type ParsedMail } from 'mailparser'
import { getValue, setValue } from '../db/inbox.js'
import { getSettings } from '../settings/settingsStore.js'
import type { InboundEmail } from './inboundParsing.js'

/**
 * Lee el buzón de Prismond por IMAP (solo lectura: no marca, mueve ni borra nada).
 * Recuerda el último UID leído; si cambia el UIDVALIDITY del buzón, vuelve a empezar desde una fecha.
 */

const LAST_UID_KEY = 'imap.lastUid'
const UID_VALIDITY_KEY = 'imap.uidValidity'
const MAX_PER_RUN = 200
const MAX_BODY_CHARS = 20_000

export interface FetchedEmail extends InboundEmail {
  uid: number
  fromName: string | null
  receivedAt: string
}

export class ImapError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImapError'
  }
}

/**
 * Trae los correos nuevos. La primera vez (o si el buzón cambió) lee desde `since`:
 * así no se importa todo el historial, solo lo recibido desde el primer envío.
 */
export async function fetchNewEmails(since: Date): Promise<FetchedEmail[]> {
  const settings = await getSettings()
  if (!settings.smtpUser || !settings.smtpPassword) throw new ImapError('Falta el correo o la contraseña del buzón en Ajustes.')
  const client = new ImapFlow({
    host: settings.imapHost,
    port: settings.imapPort,
    secure: true,
    auth: { user: settings.smtpUser, pass: settings.smtpPassword },
    logger: false,
  })
  try {
    await client.connect()
  } catch (error) {
    throw new ImapError(`No se pudo entrar al buzón por IMAP: ${error instanceof Error ? error.message : String(error)}`)
  }

  const lock = await client.getMailboxLock('INBOX', { readOnly: true })
  try {
    const mailbox = client.mailbox
    if (!mailbox) return []
    const validity = String(mailbox.uidValidity)
    const storedUid = getValue(UID_VALIDITY_KEY) === validity ? Number(getValue(LAST_UID_KEY) ?? 0) : null

    const uids = storedUid !== null
      ? (await client.search({ uid: `${storedUid + 1}:*` }, { uid: true })) || []
      : (await client.search({ since }, { uid: true })) || []
    // "N:*" devuelve el último aunque sea menor que N: se filtra.
    const fresh = uids.filter((uid) => storedUid === null || uid > storedUid).sort((a, b) => a - b)
    const pending = fresh.slice(0, MAX_PER_RUN)
    const truncated = fresh.length > MAX_PER_RUN

    const emails: FetchedEmail[] = []
    if (pending.length > 0) {
      for await (const message of client.fetch(pending, { uid: true, source: true }, { uid: true })) {
        if (!message.source) continue
        emails.push(toFetched(message.uid, await simpleParser(message.source)))
      }
    }
    // Si quedaron correos por leer, se sigue desde el último leído; si no, desde el final del buzón.
    const lastUid = truncated ? Math.max(...pending) : Math.max(storedUid ?? 0, ...pending, mailbox.uidNext - 1, 0)
    setValue(UID_VALIDITY_KEY, validity)
    setValue(LAST_UID_KEY, String(lastUid))
    return emails
  } finally {
    lock.release()
    await client.logout().catch(() => undefined)
  }
}

function toFetched(uid: number, parsed: ParsedMail): FetchedEmail {
  const from = parsed.from?.value[0]
  const references = Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : []
  const headers: Record<string, string> = {}
  for (const [key, value] of parsed.headers) {
    headers[key.toLowerCase()] = typeof value === 'string' ? value : JSON.stringify(value)
  }
  return {
    uid,
    fromAddress: (from?.address ?? '').toLowerCase(),
    fromName: from?.name || null,
    subject: parsed.subject ?? '',
    text: (parsed.text ?? '').slice(0, MAX_BODY_CHARS),
    messageId: parsed.messageId ?? null,
    inReplyTo: parsed.inReplyTo ?? null,
    references,
    headers,
    receivedAt: (parsed.date ?? new Date()).toISOString(),
  }
}
