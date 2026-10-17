import type { z } from 'zod'
import { logLlmCall } from '../db/leadState.js'
import { getSettings, type Settings } from '../settings/settingsStore.js'

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions'
const TIMEOUT_MS = 120_000
/** Vueltas por todas las keys cuando todas agotan su cupo por minuto. */
const MAX_ROUNDS = 3
const MAX_WAIT_MS = 60_000

export type GroqKeyRole = 'A' | 'B' | 'C'

const KEY_FIELD: Record<GroqKeyRole, keyof Settings> = { A: 'groqKeyA', B: 'groqKeyB', C: 'groqKeyC' }

export class GroqError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GroqError'
  }
}

export interface ChatJsonOptions<T> {
  /** Nombre del agente, para el registro de llamadas. */
  agent: string
  /** Keys en orden de preferencia: si una agota su cupo (429) se pasa a la siguiente. */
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

/**
 * Llama a Groq pidiendo JSON y lo valida con el esquema; si no lo cumple, reintenta una vez.
 * Si todas las keys agotan su cupo por minuto, espera lo que indica Groq y da otra vuelta.
 */
export async function groqChatJson<T>(options: ChatJsonOptions<T>): Promise<T> {
  const settings = await getSettings()
  const keys = options.keys
    .map((role) => ({ role, key: String(settings[KEY_FIELD[role]]) }))
    .filter(({ key }) => key)
  if (keys.length === 0) throw new GroqError(`Falta la key de Groq ${options.keys.join(' o ')}. Configúrala en Ajustes.`)

  let lastError = 'sin respuesta'
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let waitMs = 0
    for (const { role, key } of keys) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await callGroq(key, options)
        if (response.status === 429) {
          lastError = 'cupo agotado'
          waitMs = Math.max(waitMs, retryAfterMs(response))
          record(options, role, null, 'cupo agotado (429)')
          break
        }
        if (!response.ok) {
          const detail = await errorDetail(response)
          record(options, role, null, `HTTP ${response.status}: ${detail.code}`)
          // El modelo no logró producir JSON válido: se reintenta como cualquier formato malo.
          if (detail.code === 'json_validate_failed') {
            lastError = 'la respuesta no tenía el formato esperado'
            continue
          }
          throw new GroqError(`Groq respondió ${response.status} (${detail.message}).`)
        }
        const body = (await response.json()) as GroqBody
        const parsed = options.schema.safeParse(parseJson(body.choices?.[0]?.message?.content ?? ''))
        if (parsed.success) {
          record(options, role, body, null)
          return parsed.data
        }
        lastError = 'la respuesta no tenía el formato esperado'
        record(options, role, body, lastError)
      }
    }
    if (lastError !== 'cupo agotado' || round === MAX_ROUNDS - 1) break
    await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs || 10_000, MAX_WAIT_MS)))
  }
  throw new GroqError(`Groq no pudo completar la tarea (${lastError}).`)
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
