import { Hono } from 'hono'
import { z } from 'zod'
import { emailSignature } from '../content/content.js'
import { buildEmail } from '../mail/emailContent.js'
import { sendEmail, SmtpError } from '../mail/smtp.js'

/**
 * Correo de prueba: lo pides tú desde Ajustes para comprobar que sale y a qué bandeja llega.
 * Funciona aunque el modo simulación esté activado, porque va a una dirección que tú escribes.
 */

const testSchema = z.object({ to: z.email('Escribe un correo válido') })

const TEST_BODY = [
  'Hola, este es un correo de prueba de PrisBots.',
  'Si lo ves en tu bandeja de entrada (y no en spam o en Promociones), el correo de Prismond está listo para enviar.',
  'Si prefieres que no te escribamos más, avísanos.',
].join('\n')

export const mailRoutes = new Hono().post('/test', async (c) => {
  const parsed = testSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ message: 'Hay datos inválidos', fieldErrors: { to: 'Escribe un correo válido' } }, 400)
  try {
    const { text, html } = buildEmail(TEST_BODY, await emailSignature())
    const messageId = await sendEmail({ to: parsed.data.to, subject: 'Prueba de PrisBots', text, html })
    return c.json({ message: `Enviado a ${parsed.data.to}. Revisa también la carpeta de spam.`, messageId })
  } catch (error) {
    const message = error instanceof SmtpError ? error.message : 'No se pudo enviar el correo de prueba.'
    return c.json({ message }, 502)
  }
})
