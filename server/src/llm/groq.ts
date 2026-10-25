import type { z } from 'zod'
import { logLlmCall } from '../db/leadState.js'
import { getSettings, type Settings } from '../settings/settingsStore.js'
import { exhaustedUntil, inLane, isExhausted, limitKind, markExhausted, tryAgainIn, updateFromHeaders } from './groqLimits.js'

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions'
const TIMEOUT_MS = 120_000
/** Esperas por el límite por minuto antes de pasar a la siguiente key. */
const MAX_MINUTE_WAITS = 4
const MAX_MINUTE_WAIT_MS = 65_000
/** Si Groq no dice cuándo vuelve el cupo del día, la key se aparta una hora y se vuelve a probar. */
const DAY_FALLBACK_MS = 3_600_000

export type GroqKeyRole = 'A' | 'B' | 'C' | 'D' | 'E' | 'F'
/** Las keys de respaldo, de otras cuentas: entran cuando las de cada agente no pueden. */
export const BACKUP_ROLES = ['D', 'E', 'F'] as const satisfies readonly GroqKeyRole[]

const KEY_FIELD: Record<GroqKeyRole, keyof Settings> = {
  A: 'groqKeyA',
  B: 'groqKeyB',
  C: 'groqKeyC',
  D: 'groqKeyD',
  E: 'groqKeyE',
  F: 'groqKeyF',
}

let backupTurn = 0
/** Las de respaldo, empezando cada vez por una distinta: así se gastan parejo. */
export function backupOrder(): GroqKeyRole[] {
  const start = backupTurn++ % BACKUP_ROLES.length
  return [...BACKUP_ROLES.slice(start), ...BACKUP_ROLES.slice(0, start)]
}

export class GroqError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GroqError'
  }
}

export interface ChatJsonOptions<T> {
  /** Nombre del agente, para el registro de llamadas. */
  agent: string
  /** Keys en orden de preferencia: si una agota su cupo (429) se pasa a la siguiente; al final, las de respaldo. */
  keys: GroqKeyRole[]
  model: string
  system: string
  user: string
  schema: z.ZodType<T>
  reasoningEffort?: 'low' | 'medium' | 'high'
}

interface GroqBody {
  choices?: Array<{ message?: { content?: string } }>
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

/** Groq dice que esas keys no tienen cupo del día para el modelo hasta `until`. */
export class GroqQuotaError extends GroqError {
  readonly until: number

  constructor(until: number) {
    super(`Groq sin cupo del día (cupo agotado); vuelve a las ${colombiaClock(until)} y se retoma solo`)
    this.name = 'GroqQuotaError'
    this.until = until
  }
}

export const colombiaClock = (ms: number) =>
  new Date(ms).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit' })

/**
 * Llama a Groq pidiendo JSON y lo valida con el esquema; si no lo cumple, reintenta una vez.
 * Límite por minuto: se espera y se reintenta (no es una falla). Cupo del día: esa key se
 * aparta y se pasa a la siguiente; si no queda ninguna, GroqQuotaError con la hora de vuelta.
 */
export async function groqChatJson<T>(options: ChatJsonOptions<T>): Promise<T> {
  const settings = await getSettings()
  const roles = [...options.keys, ...backupOrder().filter((role) => !options.keys.includes(role))]
  const keys = roles
    .map((role) => ({ role, key: String(settings[KEY_FIELD[role]]) }))
    .filter(({ key }) => key)
  if (keys.length === 0) throw new GroqError(`Falta la key de Groq ${options.keys.join(' o ')}. Configúrala en Ajustes.`)

  let lastError = 'sin respuesta'
  for (const { role, key } of keys) {
    if (isExhausted(role, options.model)) continue
    const result = await tryKey(role, key, options)
    if (result.ok) return result.data
    lastError = result.error
  }
  const until = exhaustedUntil(keys.map(({ role }) => role), options.model)
  if (until !== null) throw new GroqQuotaError(until)
  throw new GroqError(`Groq no pudo completar la tarea (${lastError}).`)
}

/** «canales.0: Invalid option; problemas: expected string, received array» */
export function formatIssues(error: z.ZodError): string {
  return error.issues.slice(0, 4).map((issue) => `${issue.path.join('.') || 'raíz'}: ${issue.message}`).join('; ')
}

type KeyResult<T> = { ok: true; data: T } | { ok: false; error: string }

/** Una key: hasta 2 intentos por formato y hasta 4 esperas por el límite por minuto. */
async function tryKey<T>(role: GroqKeyRole, key: string, options: ChatJsonOptions<T>): Promise<KeyResult<T>> {
  let error = 'sin respuesta'
  let minuteWaits = 0
  // Si el JSON no cumple el esquema, el segundo intento le dice al modelo qué falló: si no, repite el error.
  let formatHint: string | null = null
  for (let attempt = 0; attempt < 2; ) {
    const hint = formatHint
    const response = await inLane(role, options.model, () => callGroq(key, hint ? { ...options, user: `${options.user}

${hint}` } : options))
    updateFromHeaders(role, options.model, response.headers)
    if (response.status === 429) {
      const detail = await errorDetail(response)
      if (limitKind(detail.message) === 'DAY') {
        markExhausted(role, options.model, Date.now() + (tryAgainIn(detail.message) ?? Math.max(retryAfterMs(response), DAY_FALLBACK_MS)))
        record(options, role, null, 'cupo del día agotado (429)')
        return { ok: false, error: 'cupo agotado' }
      }
      record(options, role, null, 'límite por minuto (429): se espera')
      if (++minuteWaits > MAX_MINUTE_WAITS) return { ok: false, error: 'límite por minuto' }
      await new Promise((resolve) => setTimeout(resolve, Math.min(retryAfterMs(response), MAX_MINUTE_WAIT_MS)))
      continue
    }
    attempt++
    if (!response.ok) {
      const detail = await errorDetail(response)
      record(options, role, null, `HTTP ${response.status}: ${detail.code}`)
      // El modelo no logró producir JSON válido: se reintenta como cualquier formato malo.
      if (detail.code !== 'json_validate_failed') throw new GroqError(`Groq respondió ${response.status} (${detail.message}).`)
      error = 'la respuesta no tenía el formato esperado'
      continue
    }
    const body = (await response.json()) as GroqBody
    const parsed = options.schema.safeParse(parseJson(body.choices?.[0]?.message?.content ?? ''))
    if (parsed.success) {
      record(options, role, body, null)
      return { ok: true, data: parsed.data }
    }
    error = 'la respuesta no tenía el formato esperado'
    const issues = formatIssues(parsed.error)
    formatHint = `Tu respuesta anterior no cumplía el formato pedido (${issues}). Responde de nuevo solo con el JSON pedido, con todos los campos y los valores permitidos.`
    record(options, role, body, `${error}: ${issues}`.slice(0, 300))
  }
  return { ok: false, error }
}

async function errorDetail(response: Response): Promise<{ code: string; message: string }> {
  const body = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null
  return { code: body?.error?.code ?? 'desconocido', message: (body?.error?.message ?? 'sin detalle').slice(0, 200) }
}

function retryAfterMs(response: Response): number {
  const seconds = Number(response.headers.get('retry-after'))
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 10_000
}

function record<T>(options: ChatJsonOptions<T>, keyRole: GroqKeyRole, body: GroqBody | null, error: string | null): void {
  try {
    logLlmCall({
      agent: options.agent,
      model: options.model,
      keyRole,
      promptTokens: body?.usage?.prompt_tokens ?? null,
      completionTokens: body?.usage?.completion_tokens ?? null,
      ok: error === null,
      error,
    })
  } catch {
    // El registro es informativo: si la base falla, la tarea del agente sigue.
  }
}

/** Un corte de red suele ser pasajero: se reintenta antes de dar por caída la conexión. */
const NETWORK_RETRIES = 2
const NETWORK_RETRY_DELAY_MS = 5_000

async function callGroq<T>(key: string, options: ChatJsonOptions<T>): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestGroq(key, options)
    } catch (error) {
      if (attempt >= NETWORK_RETRIES) throw error
      await new Promise((resolve) => setTimeout(resolve, NETWORK_RETRY_DELAY_MS))
    }
  }
}

async function requestGroq<T>(key: string, options: ChatJsonOptions<T>): Promise<Response> {
  try {
    return await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: options.model,
        messages: [
          { role: 'system', content: options.system },
          { role: 'user', content: options.user },
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
        ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new GroqError('No se pudo conectar con Groq.')
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
