import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { getSettings } from '../settings/settingsStore.js'
import type { Draft } from './writer.js'

/**
 * Agente 9 (local, Ollama): corrige ortografía, tildes y puntuación sin cambiar el sentido.
 * Si Ollama no está disponible, el mensaje sigue sin corregir: los supervisores también revisan la ortografía.
 */

const TIMEOUT_MS = 180_000
/** Si la corrección cambia el largo más que esto, se descarta: el corrector no debe reescribir. */
const MAX_LENGTH_CHANGE = 0.2

const correctionSchema = z.object({
  asunto: z.string().nullable(),
  cuerpo: z.string().min(1),
  cambios: z.array(z.string()).default([]),
})

const SYSTEM = `Eres corrector de estilo en español de Colombia.
Corrige SOLO ortografía, tildes, puntuación y concordancia del mensaje. No cambies el contenido, el tono, el orden ni la longitud.
Conserva los saltos de línea.
Responde solo JSON: {"asunto": "texto" | null, "cuerpo": "texto", "cambios": ["qué corregiste"]}`

export interface CorrectionResult {
  draft: Draft
  changes: string[]
  /** Por qué no se corrigió, si no se corrigió. */
  skipped: string | null
}

export async function correctDraft(draft: Draft): Promise<CorrectionResult> {
  const { ollamaUrl } = await getSettings()
  const model = await availableModel(ollamaUrl)
  if (!model) return { draft, changes: [], skipped: 'Ollama no está disponible o no tiene el modelo del corrector.' }

  try {
    const response = await fetch(`${ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        format: 'json',
        options: { temperature: 0.1 },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: JSON.stringify({ asunto: draft.subject, cuerpo: draft.body }) },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const body = (await response.json()) as { message?: { content?: string } }
    const parsed = correctionSchema.safeParse(JSON.parse(body.message?.content ?? 'null'))
    if (!parsed.success) return { draft, changes: [], skipped: 'El corrector devolvió un formato inesperado.' }

    const corrected: Draft = { subject: draft.subject === null ? null : (parsed.data.asunto ?? draft.subject), body: parsed.data.cuerpo.trim() }
    const lengthChange = Math.abs(corrected.body.length - draft.body.length) / draft.body.length
    if (lengthChange > MAX_LENGTH_CHANGE) {
      return { draft, changes: [], skipped: 'El corrector cambió demasiado el texto; se conservó el original.' }
    }
    return { draft: corrected, changes: parsed.data.cambios, skipped: null }
  } catch {
    return { draft, changes: [], skipped: 'El corrector no respondió a tiempo.' }
  }
}

async function availableModel(ollamaUrl: string): Promise<string | null> {
  try {
    const response = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(5_000) })
    const body = (await response.json()) as { models?: Array<{ name: string }> }
    const names = new Set((body.models ?? []).map((item) => item.name.replace(/:latest$/, '')))
    if (names.has(MODELS.localCorrector)) return MODELS.localCorrector
    if (names.has(MODELS.localCorrectorFallback)) return MODELS.localCorrectorFallback
    return null
  } catch {
    return null
  }
}
