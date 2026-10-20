import { getSettings, onSettingsChange } from '../settings/settingsStore.js'
import { isAllowed, type HttpMethod } from './allowlist.js'
import type { CrmErrorBody, CrmLoginResponse, CrmUser } from './types.js'

/** Margen para renovar el token antes de que caduque. */
const TOKEN_RENEWAL_MARGIN_MS = 60_000
/** Holgado: el primer pedido tras un arranque en frío del CRM puede tardar más de 30 s. */
const REQUEST_TIMEOUT_MS = 60_000

export class CrmError extends Error {
  readonly status: number
  readonly fieldErrors: Record<string, string>

  constructor(message: string, status: number, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.name = 'CrmError'
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

interface Session {
  token: string
  expiresAt: number
  user: CrmUser
}

let session: Session | null = null
let pendingLogin: Promise<Session> | null = null

// Si cambian la URL o las credenciales, la sesión anterior ya no sirve.
onSettingsChange((previous, next) => {
  if (
    previous.crmApiUrl !== next.crmApiUrl ||
    previous.crmBotEmail !== next.crmBotEmail ||
    previous.crmBotPassword !== next.crmBotPassword
  ) {
    session = null
  }
})

async function login(): Promise<Session> {
  const { crmBotEmail, crmBotPassword } = await getSettings()
  if (!crmBotEmail || !crmBotPassword) {
    throw new CrmError('Falta el correo o la contraseña del bot. Configúralos en Ajustes.', 0)
  }
  const response = await send<CrmLoginResponse>('POST', '/api/auth/login', null, {
    email: crmBotEmail,
    password: crmBotPassword,
  })
  return {
    token: response.accessToken,
    expiresAt: new Date(response.expiresAt).getTime(),
    user: response.user,
  }
}

/** Devuelve una sesión vigente; varias peticiones a la vez comparten un único login. */
async function getSession(): Promise<Session> {
  if (session && session.expiresAt - TOKEN_RENEWAL_MARGIN_MS > Date.now()) return session
  pendingLogin ??= login().finally(() => {
    pendingLogin = null
  })
  session = await pendingLogin
  return session
}

async function send<T>(method: HttpMethod, path: string, token: string | null, body?: unknown): Promise<T> {
  if (!isAllowed(method, path)) {
    throw new CrmError(`PrisBots no tiene permitido llamar a ${method} ${path}`, 0)
  }
  const { crmApiUrl } = await getSettings()
  if (!crmApiUrl) throw new CrmError('Falta la URL de la API del CRM. Configúrala en Ajustes.', 0)
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  const response = await fetchWhileWaking(crmApiUrl, method, () =>
    fetch(`${crmApiUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }),
  )

  // La página web del CRM (Vercel) devuelve HTML a todo: es el error típico de poner su URL en vez de la de la API.
  if (response.headers.get('content-type')?.includes('text/html')) {
    throw new CrmError(
      `${crmApiUrl} parece la página web del CRM, no su API. Usa la URL de la API (la de Cloud Run, …run.app).`,
      response.status,
    )
  }
  if (response.status === 204) return undefined as T
  const data = parseJson(await response.text())
  if (!response.ok) {
    const error = (data ?? {}) as CrmErrorBody
    throw new CrmError(error.message ?? `El CRM respondió ${response.status}`, response.status, error.fieldErrors)
  }
  return data as T
}

/**
 * El CRM vive en un plan gratuito: tras un rato sin uso se apaga y tarda en arrancar (y la base de
 * datos también). Mientras despierta, la conexión falla o responde 502/503/504: se espera y se
 * reintenta. Un tiempo de espera agotado solo se reintenta en lecturas, porque una escritura pudo
 * haberse guardado.
 */
export const WAKE_UP_DELAYS_MS = [5_000, 10_000, 20_000, 30_000, 45_000]
const WAKING_STATUSES = new Set([502, 503, 504])

export function shouldRetryWhileWaking(method: HttpMethod, outcome: { status: number } | { failure: 'TIMEOUT' | 'CONNECTION' }): boolean {
  if ('status' in outcome) return WAKING_STATUSES.has(outcome.status)
  return outcome.failure === 'CONNECTION' || method === 'GET'
}

async function fetchWhileWaking(crmApiUrl: string, method: HttpMethod, request: () => Promise<Response>): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const delay = WAKE_UP_DELAYS_MS[attempt]
    try {
      const response = await request()
      if (delay === undefined || !shouldRetryWhileWaking(method, { status: response.status })) return response
    } catch (cause) {
      const failure = cause instanceof Error && cause.name === 'TimeoutError' ? 'TIMEOUT' : 'CONNECTION'
      if (delay === undefined || !shouldRetryWhileWaking(method, { failure })) {
        throw new CrmError(
          failure === 'TIMEOUT'
            ? `El CRM en ${crmApiUrl} tardó más de ${REQUEST_TIMEOUT_MS / 1000} s en responder.`
            : `No se pudo conectar con el CRM en ${crmApiUrl} (se esperó a que despertara unos 2 minutos). Revisa la URL y que la API esté encendida.`,
          0,
        )
      }
    }
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
}

/** Un proxy o un error del servidor pueden devolver HTML en vez de JSON. */
function parseJson(text: string): unknown {
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Petición autenticada. Si el token deja de valer (401), inicia sesión de nuevo una sola vez. */
export async function crmRequest<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const current = await getSession()
  try {
    return await send<T>(method, path, current.token, body)
  } catch (error) {
    if (!(error instanceof CrmError) || error.status !== 401) throw error
    session = null
    const renewed = await getSession()
    return send<T>(method, path, renewed.token, body)
  }
}

export const crm = {
  get: <T>(path: string) => crmRequest<T>('GET', path),
  post: <T>(path: string, body?: unknown) => crmRequest<T>('POST', path, body ?? {}),
  put: <T>(path: string, body: unknown) => crmRequest<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => crmRequest<T>('PATCH', path, body),
  me: () => crmRequest<CrmUser>('GET', '/api/auth/me'),
}
