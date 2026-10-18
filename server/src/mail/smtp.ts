import nodemailer, { type Transporter } from 'nodemailer'
import { getSettings, type Settings } from '../settings/settingsStore.js'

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

/** Envía y devuelve el Message-ID, que sirve para enlazar la respuesta en la fase 4. */
export async function sendEmail(email: OutgoingEmail): Promise<string> {
  const settings = await getSettings()
  const from = { name: settings.senderName, address: settings.smtpUser }
  try {
    const info = await transporterFor(settings).sendMail({
      from,
      replyTo: from,
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
      ...(email.inReplyTo ? { inReplyTo: email.inReplyTo, references: email.references ?? [email.inReplyTo] } : {}),
      ...(email.attachments ? { attachments: email.attachments } : {}),
      // Permite darse de baja con un clic desde Gmail y Outlook; también mejora la entrega.
      headers: { 'List-Unsubscribe': `<mailto:${settings.smtpUser}?subject=No%20me%20escriban%20m%C3%A1s>` },
    })
    return info.messageId
  } catch (error) {
    if (error instanceof SmtpError) throw error
    throw new SmtpError(explain(error))
  }
}

function explain(error: unknown): string {
  const code = (error as { code?: string; responseCode?: number }).code
  const responseCode = (error as { responseCode?: number }).responseCode
  if (code === 'EAUTH' || responseCode === 535) return 'Hostinger rechaza el usuario o la contraseña del buzón.'
  if (code === 'ETIMEDOUT' || code === 'ECONNECTION' || code === 'ESOCKET') return 'No se pudo conectar con el servidor de correo.'
  if (responseCode === 550 || responseCode === 553) return 'El servidor rechazó el destinatario (el correo no existe o no acepta mensajes).'
  return `Error del servidor de correo: ${error instanceof Error ? error.message : String(error)}`
}
