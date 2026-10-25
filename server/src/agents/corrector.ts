import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { localOrGroqJson } from '../llm/localOrGroq.js'
import { spaceBlocks, type Draft } from './writer.js'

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
  const result = await localOrGroqJson({
    agent: 'corrector',
    models: [MODELS.localCorrector, MODELS.localCorrectorFallback],
    system: SYSTEM,
    user: JSON.stringify({ asunto: draft.subject, cuerpo: draft.body }),
    schema: correctionSchema,
    timeoutMs: TIMEOUT_MS,
  })
  if (!result.ok) return { draft, changes: [], skipped: result.reason }

  const corrected: Draft = {
    subject: draft.subject === null ? null : (result.data.asunto ?? draft.subject),
    body: spaceBlocks(result.data.cuerpo),
  }
  const lengthChange = Math.abs(corrected.body.length - draft.body.length) / draft.body.length
  if (lengthChange > MAX_LENGTH_CHANGE) {
    return { draft, changes: [], skipped: 'El corrector cambió demasiado el texto; se conservó el original.' }
  }
  return { draft: corrected, changes: result.data.cambios, skipped: null }
}
