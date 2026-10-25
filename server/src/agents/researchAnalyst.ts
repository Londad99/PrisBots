import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { groqChatJson } from '../llm/groq.js'
import { packagesForPrompt, type ServicePackage } from '../packages/packages.js'
import { PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'

/**
 * Agente 5 del bot prospector (fase 7b): escribe la investigación de un negocio como la haría
 * un operador en el asistente del CRM. Solo con lo que dice la ficha.
 */

const ORDER_CHANNELS = ['PEDIDOS', 'ORDENES', 'CITAS', 'RESERVAS', 'DELIVERY', 'OTRO'] as const

/*
 * Esquema tolerante: el 39 % de las respuestas fallaba por forma, no por fondo (viñetas como lista,
 * «medio» en minúscula, un canal inventado, un campo opcional sin poner). Se arregla aquí sin gastar otra llamada.
 */
const bullets = (value: unknown) =>
  Array.isArray(value) ? value.map((item) => `• ${String(item).replace(/^\s*[•\-*]\s*/, '')}`).join('\n') : value
const text = z.preprocess(bullets, z.string())
const optionalText = z.preprocess((value) => (value === undefined || value === '' ? null : bullets(value)), z.string().nullable())
const upper = (value: unknown) => (typeof value === 'string' ? value.trim().toUpperCase() : value)

export const researchSchema = z.object({
  tieneWeb: z.boolean().nullable().default(null),
  fortalezasWeb: optionalText,
  debilidadesWeb: optionalText,
  canales: z.preprocess(
    (value) => (Array.isArray(value) ? value.map(upper).filter((item) => ORDER_CHANNELS.includes(item as never)).slice(0, 6) : []),
    z.array(z.enum(ORDER_CHANNELS)),
  ),
  notasCanales: optionalText,
  problemas: text.pipe(z.string().min(10)),
  oportunidades: text.pipe(z.string().min(10)),
  solucion: text.pipe(z.string().min(10)),
  observaciones: optionalText,
  nivel: z.preprocess(upper, z.enum(['BAJO', 'MEDIO', 'ALTO'])),
  paquete: z.string(),
  dudoso: z.boolean().default(false),
  motivoDuda: optionalText,
})

export type ResearchDraft = z.infer<typeof researchSchema>

const SYSTEM = `Eres analista comercial de Prismond. ${PRISMOND_CONTEXT}
Escribes la investigación de un negocio, como la registraría una persona del equipo en el CRM antes de contactarlo.
Reglas que nunca se rompen:
- Solo afirmas lo que dice la ficha o el análisis del enlace. No inventes seguidores, horarios, precios, años, cifras ni reseñas.
- No sabes nada del Instagram por dentro (publicaciones, seguidores, biografía): no lo afirmes.
- El negocio SÍ está en Google Maps (de ahí lo sacó el equipo): nunca digas que «no aparece en Google». Lo que le falta es web propia o un perfil completo; dilo así.
- Si la ficha dice que ya le va bien en Google Maps, su perfil de Maps NO es un problema: ya tiene la confianza del público, y con una web propia quien lo encuentra ve la carta, las fotos y cómo llegar, y termina yendo o pidiendo.
- No uses «solo», «únicamente» ni «nada más» sobre cómo vende: casi siempre tiene también el local o el teléfono.
- «tieneWeb» es true solo si el análisis dice que su enlace es una web propia; si es un Drive, Linktree, red social, WhatsApp o plataforma, es false.
- fortalezasWeb y debilidadesWeb solo si tiene web propia; si no, null.
- canales: los que la ficha muestra y los típicos de su rubro (una cafetería recibe PEDIDOS; si tiene domicilio, DELIVERY). En notasCanales di cuáles son evidencia y cuáles se suponen por el rubro.
- problemas: lo que hoy le cuesta clientes o ventas, en palabras sencillas. oportunidades: qué ganaría. solucion: el paquete de Prismond que encaja y por qué, con su nombre exacto.
- paquete: el id exacto de uno de los paquetes.
- nivel: parte del nivel que calculó el CRM; súbelo o bájalo un paso solo con una razón de la ficha, y dila en observaciones.
- Cada campo de texto en viñetas «• », una por línea, máximo 4. Español de Colombia, frases cortas.
- dudoso = true si con la ficha no se puede escribir una investigación honesta (casi no hay datos o se contradicen), con el motivo en motivoDuda.
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"tieneWeb": true|false|null, "fortalezasWeb": "…"|null, "debilidadesWeb": "…"|null, "canales": ["PEDIDOS", …], "notasCanales": "…"|null, "problemas": "…", "oportunidades": "…", "solucion": "…", "observaciones": "…"|null, "nivel": "BAJO"|"MEDIO"|"ALTO", "paquete": "id", "dudoso": true|false, "motivoDuda": "…"|null}`

export interface AnalystInput {
  fichaMarkdown: string
  packages: ServicePackage[]
  /** Problemas que encontró el supervisor en el intento anterior. */
  feedback: string[]
  previous: ResearchDraft | null
}

export async function draftResearch(input: AnalystInput): Promise<ResearchDraft> {
  const parts = [`Paquetes de Prismond:\n${packagesForPrompt(input.packages)}`, tagged('ficha', input.fichaMarkdown)]
  if (input.previous && input.feedback.length > 0) {
    parts.push(
      `Tu versión anterior:\n${tagged('datos', JSON.stringify(input.previous, null, 1))}`,
      `Corrige todo esto:\n${input.feedback.map((item) => `- ${item}`).join('\n')}`,
    )
  }
  return groqChatJson({
    agent: 'analista-prospeccion',
    keys: ['A', 'C', 'B'],
    model: MODELS.researchAnalyst,
    system: SYSTEM,
    user: parts.join('\n\n'),
    schema: researchSchema,
    reasoningEffort: 'medium',
  })
}
