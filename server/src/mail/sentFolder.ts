import { ImapFlow } from 'imapflow'
import { getSettings } from '../settings/settingsStore.js'

/**
 * Copia en «Enviados» del buzón (IMAP). Enviar por SMTP no guarda nada en el buzón: sin esta copia,
 * el webmail de Hostinger no muestra lo que salió ni el hilo cuando el negocio responde.
 * Si la copia falla, el correo ya salió: se avisa en el registro y no se reintenta el envío.
 */

/** Carpetas de enviados habituales, por si el servidor no marca la suya como \Sent. */
const SENT_NAMES = ['Sent', 'INBOX.Sent', 'Sent Messages', 'Sent Items', 'Enviados']

export async function saveToSentFolder(raw: Buffer, messageId: string, sentAt: Date): Promise<void> {
  const settings = await getSettings()
  const client = new ImapFlow({
    host: settings.imapHost,
    port: settings.imapPort,
    secure: true,
    auth: { user: settings.smtpUser, pass: settings.smtpPassword },
    logger: false,
  })
  await client.connect()
  try {
    const folders = await client.list()
    const sent = folders.find((folder) => folder.specialUse === '\\Sent') ?? folders.find((folder) => SENT_NAMES.includes(folder.path))
    if (!sent) throw new Error('El buzón no tiene carpeta de enviados.')
    // Nunca dos copias del mismo correo (por ejemplo, al copiar a mano los que ya habían salido).
    const lock = await client.getMailboxLock(sent.path)
    try {
      const existing = await client.search({ header: { 'message-id': messageId } }, { uid: true })
      if (existing && existing.length > 0) return
    } finally {
      lock.release()
    }
    await client.append(sent.path, raw, ['\\Seen'], sentAt)
  } finally {
    await client.logout().catch(() => undefined)
  }
}
