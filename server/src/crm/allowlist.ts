/**
 * Endpoints del CRM que PrisBots puede llamar (DISENO.md, sección 4).
 * El bot es ADMIN, así que esta lista es lo que impide que borre o toque
 * algo que no le corresponde. Nunca se añade un DELETE.
 */

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH'

const ID = '\\d+'

const ALLOWED: ReadonlyArray<readonly [HttpMethod, RegExp]> = [
  ['POST', route('/api/auth/login')],
  ['GET', route('/api/auth/me')],
  ['GET', route('/api/company')],
  ['GET', route('/api/review')],
  ['POST', route(`/api/review/${ID}/claim`)],
  ['POST', route(`/api/review/${ID}/return`)],
  ['GET', route(`/api/leads/${ID}`)],
  // Solo para guardar el correo que encuentra el buscador de contacto (crm/leadWriter.ts).
  ['PUT', route(`/api/leads/${ID}`)],
  ['GET', route(`/api/leads/${ID}/research`)],
  ['GET', route(`/api/leads/${ID}/interactions`)],
  ['POST', route(`/api/leads/${ID}/interactions`)],
  ['PATCH', route(`/api/leads/${ID}/status`)],
  ['POST', route(`/api/leads/${ID}/discard`)],
  ['POST', route('/api/follow-ups')],
]

function route(path: string): RegExp {
  return new RegExp(`^${path}$`)
}

export function isAllowed(method: HttpMethod, path: string): boolean {
  const pathWithoutQuery = path.split('?')[0] ?? ''
  return ALLOWED.some(([allowedMethod, pattern]) => allowedMethod === method && pattern.test(pathWithoutQuery))
}
