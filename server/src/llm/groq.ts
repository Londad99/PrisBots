import type { z } from 'zod'
import { getSettings, type Settings } from '../settings/settingsStore.js'

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions'
const TIMEOUT_MS = 120_000

export type GroqKeyRole = 'A' | 'B' | 'C'

const KEY_FIELD: Record<GroqKeyRole, keyof Settings> = { A: 'groqKeyA', B: 'groqKeyB', C: 'groqKeyC' }

export class GroqError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GroqError'
  }
}

export interface ChatJsonOptions<T> {
  /** Keys en orden de preferencia: si una agota su cupo (429) se pasa a la siguiente. */
  keys: GroqKeyRole[]
  model: string
  system: string
  user: string
  schema: z.ZodType<T>
  reasoningEffort?: 'low' | 'medium' | 'high'
}

/** Llama a Groq pidiendo JSON y lo valida con el esquema; si no lo cumple, reintenta una vez. */
export async function groqChatJson<T>(options: ChatJsonOptions<T>): Promise<T> {
  const settings = await getSettings()
  const keys = options.keys.map((role) => String(settings[KEY_FIELD[role]])).filter(Boolean)
  if (keys.length === 0) throw new GroqError(`Falta la key de Groq ${options.keys.join(' o ')}. Configúrala en Ajustes.`)

  let lastError = 'sin respuesta'
  for (const key of keys) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await callGroq(key, options)
      if (response.status === 429) {
        lastError = 'cupo agotado'
        break
      }
      if (!response.ok) throw new GroqError(`Groq respondió ${response.status}.`)
      const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
      const parsed = options.schema.safeParse(parseJson(body.choices?.[0]?.message?.content ?? ''))
      if (parsed.success) return parsed.data
      lastError = 'la respuesta no tenía el formato esperado'
    }
  }
  throw new GroqError(`Groq no pudo completar la tarea (${lastError}).`)
}

async function callGroq<T>(key: string, options: ChatJsonOptions<T>): Promise<Response> {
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
