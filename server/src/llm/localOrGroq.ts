import { MODELS } from '../config/models.js'
import { backupOrder, groqChatJson } from './groq.js'
import { OLLAMA_UNAVAILABLE, ollamaChatJson, type OllamaJsonOptions, type OllamaResult } from './ollama.js'

/**
 * Lo que hace un modelo local, con Groq de respaldo si Ollama está apagado: un modelo pequeño con
 * su propio cupo, primero en las keys de respaldo. Así clasificar respuestas, filtrar cadenas y
 * corregir no se saltan cuando Ollama no está abierto. Si Ollama responde mal, no se repite en Groq.
 */
export async function localOrGroqJson<T>(options: OllamaJsonOptions<T> & { agent: string }): Promise<OllamaResult<T>> {
  const local = await ollamaChatJson(options)
  if (local.ok || local.reason !== OLLAMA_UNAVAILABLE) return local
  try {
    const data = await groqChatJson({
      agent: options.agent,
      keys: [...backupOrder(), 'C', 'B', 'A'],
      model: MODELS.ollamaFallback,
      system: options.system,
      user: options.user,
      schema: options.schema,
      reasoningEffort: 'low',
    })
    return { ok: true, data, model: MODELS.ollamaFallback }
  } catch (error) {
    return { ok: false, reason: `${OLLAMA_UNAVAILABLE} Groq de respaldo tampoco pudo: ${error instanceof Error ? error.message : 'error'}` }
  }
}
