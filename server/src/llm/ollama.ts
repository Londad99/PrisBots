import type { z } from 'zod'
import { getSettings } from '../settings/settingsStore.js'

/**
 * Modelos locales (Ollama): no gastan keys de Groq. Si Ollama no está abierto o no tiene
 * el modelo, devuelve null y quien llama decide qué hacer (seguir sin corregir, dejar para revisar…).
 */

export interface OllamaJsonOptions<T> {
  /** Modelos en orden de preferencia; se usa el primero que esté descargado. */
  models: string[]
  system: string
  user: string
  schema: z.ZodType<T>
  timeoutMs: number
  temperature?: number
}

export type OllamaResult<T> = { ok: true; data: T; model: string } | { ok: false; reason: string }

/** Ollama apagado o sin el modelo (no es un error del modelo): ahí entra Groq de respaldo. */
export const OLLAMA_UNAVAILABLE = 'Ollama no está disponible o no tiene el modelo.'

export async function ollamaChatJson<T>(options: OllamaJsonOptions<T>): Promise<OllamaResult<T>> {
  const { ollamaUrl } = await getSettings()
  const model = await firstAvailable(ollamaUrl, options.models)
  if (!model) return { ok: false, reason: OLLAMA_UNAVAILABLE }
  try {
    const response = await fetch(`${ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        format: 'json',
        options: { temperature: options.temperature ?? 0.1 },
        messages: [
          { role: 'system', content: options.system },
          { role: 'user', content: options.user },
        ],
      }),
      signal: AbortSignal.timeout(options.timeoutMs),
    })
    const body = (await response.json()) as { message?: { content?: string } }
    const parsed = options.schema.safeParse(parseJson(body.message?.content ?? ''))
    return parsed.success ? { ok: true, data: parsed.data, model } : { ok: false, reason: 'El modelo local devolvió un formato inesperado.' }
  } catch {
    return { ok: false, reason: 'El modelo local no respondió a tiempo.' }
  }
}

async function firstAvailable(ollamaUrl: string, models: string[]): Promise<string | null> {
  try {
    const response = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(5_000) })
    const body = (await response.json()) as { models?: Array<{ name: string }> }
    const names = new Set((body.models ?? []).map((item) => item.name.replace(/:latest$/, '')))
    return models.find((model) => names.has(model)) ?? null
  } catch {
    return null
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
