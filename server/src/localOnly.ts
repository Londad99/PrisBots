import type { MiddlewareHandler } from 'hono'

/**
 * Escuchar en 127.0.0.1 no basta: cualquier web abierta en el navegador puede
 * mandar peticiones a localhost. Sin esto, una página maliciosa podría cambiar
 * la URL del CRM en Ajustes y quedarse con la contraseña del bot.
 * - Host: frena el DNS rebinding (un dominio externo que resuelve a 127.0.0.1).
 * - Origin: si el navegador lo envía, tiene que ser la propia interfaz local.
 * - JSON obligatorio en escrituras: un formulario de otra web no puede enviarlo
 *   sin una preflight CORS, que este servidor nunca aprueba.
 */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

export const localOnly: MiddlewareHandler = async (c, next) => {
  const host = c.req.header('host') ?? ''
  const origin = c.req.header('origin')
  if (!LOCAL_HOST.test(host) || (origin !== undefined && !LOCAL_ORIGIN.test(origin))) {
    return c.json({ message: 'Solo se permiten peticiones desde la interfaz local de PrisBots' }, 403)
  }
  const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)
  if (isWrite && !c.req.header('content-type')?.startsWith('application/json')) {
    return c.json({ message: 'Las peticiones de escritura deben ser JSON' }, 415)
  }
  await next()
}
