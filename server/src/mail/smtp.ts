import { randomUUID } from 'node:crypto'
import nodemailer, { type Transporter } from 'nodemailer'
import MailComposer from 'nodemailer/lib/mail-composer/index.js'
import type Mail from 'nodemailer/lib/mailer/index.js'
import { getSettings, type Settings } from '../settings/settingsStore.js'
import { saveToSentFolder } from './sentFolder.js'

/** Envío por SMTP (Hostinger). El transporte se recrea si cambian los ajustes. */

export class SmtpError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SmtpError'
  }
}

let cached: { signature: string; transporter: Transporter } | null = null

function transporterFor(settings: Settings): Transporter {
  if (!settings.smtpUser || !settings.smtpPassword) {
    throw new SmtpError('Falta el correo o la contraseña del buzón. Configúralos en Ajustes.')
  }
  const signature = [settings.smtpHost, settings.smtpPort, settings.smtpUser, settings.smtpPassword].join('|')
  if (cached?.signature !== signature) {
    cached = {
      signature,
      transporter: nodemailer.createTransport({
        host: settings.smtpHost,
        port: settings.smtpPort,
        secure: settings.smtpPort === 465,
        auth: { user: settings.smtpUser, pass: settings.smtpPassword },
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 30_000,
      }),
    }
  }
  return cached.transporter
}

/** Comprueba usuario y contraseña con el servidor, sin enviar nada. */
export async function verifySmtp(): Promise<string> {
  const settings = await getSettings()
  try {
    await transporterFor(settings).verify()
    return `Conectado a ${settings.smtpHost}:${settings.smtpPort} como ${settings.smtpUser}.`
  } catch (error) {
    if (error instanceof SmtpError) throw error
    throw new SmtpError(explain(error))
  }
}

export interface OutgoingEmail {
  to: string
  subject: string
  text: string
  html: string
  /** Toques de seguimiento: Message-ID del último correo del hilo y de todos los anteriores. */
  inReplyTo?: string
  references?: string[]
  /** Respuesta con propuesta: el PDF. */
  attachments?: Array<{ filename: string; content: Buffer; contentType: string }>
}

/** Las cabeceras y el cuerpo exactos del correo: los mismos para enviarlo y para su copia en «Enviados». */
function mailOptions(email: OutgoingEmail, settings: Settings, messageId: string, date: Date): Mail.Options {
  const from = { name: settings.senderName, address: settings.smtpUser }
  return {
    from,
    replyTo: from,
    to: email.to,
    subject: email.subject,
    text: email.text,
    html: email.html,
    messageId,
    date,
    ...(email.inReplyTo ? { inReplyTo: email.inReplyTo, references: email.references ?? [email.inReplyTo] } : {}),
    ...(email.attachments ? { attachments: email.attachments } : {}),
    // Permite darse de baja con un clic desde Gmail y Outlook; también mejora la entrega.
    headers: { 'List-Unsubscribe': `<mailto:${settings.smtpUser}?subject=No%20me%20escriban%20m%C3%A1s>` },
  }
}

/** Envía, guarda la copia en «Enviados» y devuelve el Message-ID, que enlaza la respuesta en la fase 4. */
export async function sendEmail(email: OutgoingEmail): Promise<string> {
  const settings = await getSettings()
  const date = new Date()
  const options = mailOptions(email, settings, `<${randomUUID()}@${settings.smtpUser.split('@')[1] ?? 'prismond.com'}>`, date)
  let messageId: string
  try {
    messageId = (await transporterFor(settings).sendMail(options)).messageId
  } catch (error) {
    if (error instanceof SmtpError) throw error
    throw new SmtpError(explain(error))
  }
  try {
    await saveToSentFolder(await new MailComposer(options).compile().build(), messageId, date)
  } catch (error) {
    // El correo ya salió: si la copia falla, no se toca el envío.
    console.warn(`No se guardó la copia en Enviados de ${messageId}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return messageId
}

/** La copia en «Enviados» de un correo que salió antes de guardarlas, con su mismo Message-ID y fecha. */
export async function saveSentCopy(email: OutgoingEmail, messageId: string, sentAt: Date): Promise<void> {
  const options = mailOptions(email, await getSettings(), messageId, sentAt)
  await saveToSentFolder(await new MailComposer(options).compile().build(), messageId, sentAt)
}

function explain(error: unknown): string {
  const code = (error as { code?: string; responseCode?: number }).code
  const responseCode = (error as { responseCode?: number }).responseCode
  if (code === 'EAUTH' || responseCode === 535) return 'Hostinger rechaza el usuario o la contraseña del buzón.'
  if (code === 'ETIMEDOUT' || code === 'ECONNECTION' || code === 'ESOCKET') return 'No se pudo conectar con el servidor de correo.'
  if (responseCode === 550 || responseCode === 553) return 'El servidor rechazó el destinatario (el correo no existe o no acepta mensajes).'
  return `Error del servidor de correo: ${error instanceof Error ? error.message : String(error)}`
}
