/** Cliente HTTP del servidor local de PrisBots (Vite hace proxy de /api). */

export class ApiError extends Error {
  readonly status: number
  readonly fieldErrors: Record<string, string>

  constructor(message: string, status: number, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

/** `timeoutMs`: si el PC de PrisBots está suspendido, Tailscale no contesta: sin límite, la espera es larga. */
interface RequestOptions {
  timeoutMs?: number
}

async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: options.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : undefined,
    })
  } catch {
    throw new ApiError('No se pudo conectar con el servidor de PrisBots. ¿Está encendido?', 0)
  }
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = (data ?? {}) as { message?: string; fieldErrors?: Record<string, string> }
    throw new ApiError(
      error.message ?? `El servidor de PrisBots respondió ${response.status}`,
      response.status,
      error.fieldErrors,
    )
  }
  return data as T
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, body ?? {}, options),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
}

/** No llegó al servidor (apagado, suspendido o sin red): distinto de que el servidor dijera que no. */
export const isConnectionError = (error: unknown): boolean => error instanceof ApiError && error.status === 0
