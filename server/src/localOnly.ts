import type { Context, MiddlewareHandler } from 'hono'
import { isLoopback, isTailscale, isTailscaleHost } from './access/network.js'
import { hasValidSession } from './access/operatorSession.js'
import { getSettings } from './settings/settingsStore.js'

/**
 * Escuchar en 127.0.0.1 no basta: cualquier web abierta en el navegador puede
 * mandar peticiones a localhost. Sin esto, una página maliciosa podría cambiar
 * la URL del CRM en Ajustes y quedarse con la contraseña del bot.
 * - Host: frena el DNS rebinding (un dominio externo que resuelve a 127.0.0.1).
 * - Origin: si el navegador lo envía, tiene que ser la propia interfaz local.
 * - JSON obligatorio en escrituras: un formulario de otra web no puede enviarlo
 *   sin una preflight CORS, que este servidor nunca aprueba.
 *
 * La operadora llega por Tailscale a través de Vite, que escribe su IP real en
 * CLIENT_HEADER (pisando la que mande el navegador). Ella solo ve «Para enviar»
 * (OPERATOR_ROUTES) y necesita el PIN.
 */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
export const CLIENT_HEADER = 'x-prisbots-client'

export type Role = 'admin' | 'operator'

/**
 * Lo que la operadora puede pedir: sus mensajes, los que ya envió (y anotar su respuesta), la guía
 * para contestar, su asistente, las imágenes, los logos, el archivo y los paquetes (solo leer).
 */
const OPERATOR_ROUTES: Array<[method: string, path: RegExp]> = [
  ['GET', /^\/operator\/drafts$/],
  ['GET', /^\/operator\/sent$/],
  ['GET', /^\/operator\/quick-replies$/],
  ['GET', /^\/operator\/assistant$/],
  ['POST', /^\/operator\/assistant\/messages$/],
  ['GET', /^\/packages$/],
  ['POST', /^\/operator\/drafts\/\d+\/sent$/],
  ['POST', /^\/operator\/drafts\/\d+\/reply$/],
  ['POST', /^\/operator\/drafts\/\d+\/discard$/],
  ['GET', /^\/outbox\/operator\.html$/],
  ['GET', /^\/proposal\/drafts\/\d+\/(sketch|google|image)$/],
  ['GET', /^\/proposal\/logos\/\d+$/],
  ['POST', /^\/proposal\/logos\/\d+(\/auto|\/remove)?$/],
]
/** Para entrar o salir no hace falta la sesión. */
const SESSION_ROUTES: Array<[method: string, path: RegExp]> = [
  ['GET', /^\/access$/],
  ['POST', /^\/access\/(unlock|lock)$/],
]

const matches = (routes: Array<[string, RegExp]>, method: string, path: string) =>
  routes.some(([allowed, pattern]) => allowed === method && pattern.test(path))

/** De dónde viene: la IP que puso Vite, o este mismo equipo si se llamó directo a la API. */
export function clientAddress(c: Context): string {
  return c.req.header(CLIENT_HEADER)?.trim() || '127.0.0.1'
}

export function roleOf(c: Context): Role | null {
  const address = clientAddress(c)
  if (isLoopback(address)) return 'admin'
  return isTailscale(address) ? 'operator' : null
}

function originAllowed(role: Role, host: string, origin: string | undefined): boolean {
  if (role === 'admin') return LOCAL_HOST.test(host) && (origin === undefined || LOCAL_ORIGIN.test(origin))
  return isTailscaleHost(host) && (origin === undefined || origin === `http://${host}`)
}

export const localOnly: MiddlewareHandler = async (c, next) => {
  const role = roleOf(c)
  const host = c.req.header('host') ?? ''
  if (!role || !originAllowed(role, host, c.req.header('origin'))) {
    return c.json({ message: 'Solo se permiten peticiones desde la interfaz de PrisBots' }, 403)
  }
  const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)
  if (isWrite && !c.req.header('content-type')?.startsWith('application/json')) {
    return c.json({ message: 'Las peticiones de escritura deben ser JSON' }, 415)
  }
  if (role === 'operator') {
    const path = c.req.path.replace(/^\/api/, '')
    const method = c.req.method === 'HEAD' ? 'GET' : c.req.method
    if (!matches(SESSION_ROUTES, method, path)) {
      if (!matches(OPERATOR_ROUTES, method, path)) return c.json({ message: 'Esto no está disponible para la operadora.' }, 403)
      if (!hasValidSession(c.req.header('cookie'), (await getSettings()).operatorPin)) return c.json({ message: 'Escribe el PIN para entrar.' }, 401)
    }
  }
  await next()
}
