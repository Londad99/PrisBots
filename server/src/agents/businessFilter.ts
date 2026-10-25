import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { localOrGroqJson } from '../llm/localOrGroq.js'
import { PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'

/**
 * Agente 4 del bot prospector, parte con IA local (Ollama, sin keys): ¿este negocio es un
 * cliente posible de Prismond? Las cadenas conocidas ya las descartó el código.
 */

export type FilterDecision = 'SI' | 'NO' | 'DUDOSO'

export interface FilterResult {
  decision: FilterDecision
  /** Motivo en una frase, en español. */
  reason: string
  /** true si el modelo cree que es una cadena o franquicia que el código no conocía. */
  chain: boolean
}

const schema = z.object({
  califica: z.enum(['SI', 'NO', 'DUDOSO']),
  cadena: z.boolean(),
  motivo: z.string().min(3).max(300),
})

const SYSTEM = `Eres el filtro del equipo de prospección de Prismond. ${PRISMOND_CONTEXT}
Decides si un negocio encontrado en Google Maps es un cliente posible.
Califican (SI): pymes colombianas que atienden público (cafeterías, panaderías, restaurantes, heladerías, comidas rápidas, tiendas, salones, etc.) y deciden desde el propio negocio.
No califican (NO): cadenas o franquicias nacionales o internacionales, supermercados, entidades públicas, colegios y universidades, hospitales y clínicas grandes, hoteles de cadena, y negocios que claramente no venden al público.
DUDOSO: si con los datos no se puede saber (por ejemplo, un nombre que podría ser una franquicia pequeña). Ante la duda, DUDOSO, nunca SI.
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"califica": "SI" | "NO" | "DUDOSO", "cadena": true | false, "motivo": "una frase"}`

/** null si Ollama no está disponible: entonces se sigue con las reglas del código. */
export async function filterBusiness(fichaMarkdown: string): Promise<FilterResult | null> {
  const result = await localOrGroqJson({
    agent: 'filtro-negocios',
    models: [MODELS.businessFilter, MODELS.businessFilterFallback],
    system: SYSTEM,
    user: tagged('ficha', fichaMarkdown),
    schema,
    timeoutMs: 90_000,
  })
  if (!result.ok) return null
  return { decision: result.data.califica, reason: result.data.motivo, chain: result.data.cadena }
}
