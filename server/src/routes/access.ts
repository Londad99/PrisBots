import { Hono } from 'hono'
import { z } from 'zod'
import { ownTailscaleAddress } from '../access/network.js'
import { COOKIE_MAX_AGE_SECONDS, hasValidSession, OPERATOR_COOKIE, tryPin } from '../access/operatorSession.js'
import { clientAddress, roleOf } from '../localOnly.js'
import { getSettings } from '../settings/settingsStore.js'

/** Quién está mirando (tú en este equipo o la operadora por Tailscale) y la entrada con PIN. */

export type AccessResponse =
  | { role: 'admin'; operatorUrl: string | null; operatorPinSet: boolean }
  | { role: 'operator'; unlocked: boolean }

/** El puerto de la interfaz (Vite), que es el que abre la operadora. */
const WEB_PORT = 5180
const pinSchema = z.object({ pin: z.string().trim().max(10) })

function cookie(value: string, maxAge: number): string {
  return `${OPERATOR_COOKIE}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`
}

export const accessRoutes = new Hono()
  .get('/', async (c) => {
    const settings = await getSettings()
    if (roleOf(c) === 'admin') {
      const address = ownTailscaleAddress()
      const body: AccessResponse = { role: 'admin', operatorUrl: address ? `http://${address}:${WEB_PORT}` : null, operatorPinSet: Boolean(settings.operatorPin) }
      return c.json(body)
    }
    const body: AccessResponse = { role: 'operator', unlocked: hasValidSession(c.req.header('cookie'), settings.operatorPin) }
    return c.json(body)
  })
  .post('/unlock', async (c) => {
    const parsed = pinSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ message: 'Escribe el PIN.' }, 400)
    const result = tryPin(clientAddress(c), parsed.data.pin, (await getSettings()).operatorPin)
    if (!result.ok) return c.json({ message: result.message }, 401)
    c.header('Set-Cookie', cookie(result.token, COOKIE_MAX_AGE_SECONDS))
    return c.json({ ok: true })
  })
  .post('/lock', (c) => {
    c.header('Set-Cookie', cookie('', 0))
    return c.json({ ok: true })
  })
