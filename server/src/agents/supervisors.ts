import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { citedFact, type MarketFact } from '../content/content.js'
import type { Channel } from '../db/leadState.js'
import { groqChatJson, type GroqKeyRole } from '../llm/groq.js'
import type { ServicePackage } from '../packages/packages.js'
import { CHANNEL_FORMAT, PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'
import type { Draft } from './writer.js'

/**
 * Agentes 11 y 12: revisan el mensaje terminado con la misma lista, cada uno con su enfoque
 * (DISENO.md, sección 9). Modelos de familias distintas y keys distintas.
 */

export const CHECKLIST = [
  'Todas las afirmaciones sobre el negocio salen de la ficha.',
  'El paquete encaja con los problemas de la ficha.',
  'Se dirige al negocio (o a su contacto) por su nombre y menciona algo concreto suyo.',
  'Tono profesional y cercano, sin exageraciones ni resultados garantizados o medibles. Los beneficios cualitativos que pide la guía (más público, más clientes, más ventas en línea) SÍ están permitidos.',
  'Una sola llamada a la acción: la consulta inicial gratis con un ingeniero, como pregunta fácil de contestar.',
  'Se lee natural en el canal (las palabras y las líneas ya las verificó el código: no las penalices).',
  'Ortografía, tildes y puntuación perfectas en español de Colombia.',
  'Sin precios.',
  'Incluye una salida amable para que pidan no recibir más mensajes.',
  'Sigue la estructura de la guía: presentación, observación, mejora con el paquete, llamada a la acción.',
  'No dice ser un bot ni firma con el nombre de una persona.',
  'Si hay cifras, son solo las del dato de mercado aprobado y citan su fuente.',
  'No supone problemas ni dificultades que la ficha no muestre, y no reprocha nada al negocio.',
] as const

/** Puntos en los que se fija cada supervisor (1-based). Los dos califican todos. */
export const FOCUS = {
  commercial: [2, 3, 5, 6, 10],
  brand: [1, 4, 7, 8, 9, 11, 12, 13],
}

export interface Review {
  supervisor: 'comercial' | 'marca'
  approved: boolean
  /** Nota de 1 a 5 por punto de la lista. */
  scores: number[]
  comments: string[]
}

/** Nota mínima en cualquier punto para aprobar (DISENO.md, sección 9). */
export const MIN_SCORE = 4

export const reviewSchema = z.object({
  aprobado: z.boolean(),
  notas: z.array(z.number().int().min(1).max(5)).length(CHECKLIST.length),
  comentarios: z.array(z.string()).default([]),
})

function systemPrompt(role: 'comercial' | 'marca'): string {
  const focus = role === 'comercial' ? FOCUS.commercial : FOCUS.brand
  const mission =
    role === 'comercial'
      ? '¿Este mensaje vende? Juzgas el encaje del paquete, la personalización, la claridad de la propuesta y la llamada a la acción.'
      : '¿Este mensaje nos representa bien y sin riesgo? Juzgas veracidad, tono, ortografía, honestidad y requisitos legales.'
  return `Eres el supervisor ${role} de Prismond. ${PRISMOND_CONTEXT}
${mission}
Califica de 1 a 5 cada punto de esta lista (5 = impecable), siendo especialmente exigente en los puntos ${focus.join(', ')}:
${CHECKLIST.map((item, index) => `${index + 1}. ${item}`).join('\n')}
Apruebas solo si el mensaje está listo para enviarse tal cual y ningún punto tiene menos de ${MIN_SCORE}.
Si no lo apruebas, los comentarios dicen exactamente qué cambiar, en frases cortas y accionables.
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"aprobado": true | false, "notas": [${CHECKLIST.length} enteros de 1 a 5, en orden], "comentarios": ["..."]}`
}

export interface ReviewInput {
  draft: Draft
  channel: Exclude<Channel, 'NONE'>
  dossierMarkdown: string
  servicePackage: ServicePackage
  fact: MarketFact | null
  guide: string
  /** 0 = primer mensaje; 1 a 3 = toque de seguimiento (más corto; el 3 es una despedida sin llamada a la acción). */
  touch?: number
  /** Respuesta a quien mostró interés (contenido/respuesta.md). */
  reply?: boolean
}

async function review(role: 'comercial' | 'marca', input: ReviewInput): Promise<Review> {
  const keys: GroqKeyRole[] = role === 'comercial' ? ['B', 'A', 'C'] : ['C', 'A', 'B']
  const user = [
    `Guía de mensajes de Prismond:\n${input.guide}`,
    `Canal: ${CHANNEL_FORMAT[input.channel]}`,
    `Paquete ofrecido: ${input.servicePackage.name}`,
    input.fact
      ? `Dato de mercado aprobado (esta es la versión que se cita en este canal, completa tal cual): «${citedFact(input.fact, input.channel)}» — ${input.fact.fuente}`
      : 'No hay dato de mercado aprobado.',
    'El canal y el destinatario los eligió el sistema (correo del negocio o WhatsApp a su móvil): no los juzgues.',
    input.touch
      ? `Es el TOQUE ${input.touch} de seguimiento (no respondió antes). Juzga con la sección «Toque ${input.touch}» de la guía: es más corto que el primer mensaje${input.touch === 3 ? ', es una despedida y no necesita llamada a la acción (califica el punto 5 con 5 si no presiona)' : ''}.`
      : '',
    input.reply
      ? 'Es la RESPUESTA a un negocio que nos contestó con interés o con una pregunta (su mensaje está al final de la ficha). Juzga con la guía de la respuesta: debe responder lo que preguntó sin inventar, presentar la propuesta que va con el mensaje (sin escribir precios) e invitar a la consulta inicial gratis. El punto 9 (salida amable) no aplica: califícalo con 5 si no presiona. En el punto 10, la estructura es la de la guía de la respuesta. En el punto 8, mencionar que la propuesta trae la inversión sin escribir cifras está bien.'
      : '',
    tagged('ficha', input.dossierMarkdown),
    tagged('mensaje', `${input.draft.subject ? `Asunto: ${input.draft.subject}\n` : ''}${input.draft.body}`),
  ].join('\n\n')

  const result = await groqChatJson({
    agent: `supervisor-${role}`,
    keys,
    model: role === 'comercial' ? MODELS.commercialSupervisor : MODELS.brandSupervisor,
    system: systemPrompt(role),
    user,
    schema: reviewSchema,
    // 'high' generaba respuestas enormes y JSON roto (json_validate_failed); 'medium' basta para revisar.
    ...(role === 'comercial' ? { reasoningEffort: 'medium' as const } : {}),
  })
  // Decide el código por las notas: los modelos a veces dicen "no aprobado" con todo en 5, o al revés.
  const approved = result.notas.every((score) => score >= MIN_SCORE)
  return { supervisor: role, approved, scores: result.notas, comments: approved ? [] : result.comentarios }
}

export async function superviseDraft(input: ReviewInput): Promise<Review[]> {
  return Promise.all([review('comercial', input), review('marca', input)])
}

/** Lo que los supervisores piden cambiar, para el siguiente intento del redactor. */
export function feedbackFrom(reviews: Review[]): string[] {
  return reviews.flatMap((item) => {
    const lowPoints = item.scores
      .map((score, index) => ({ score, index }))
      .filter(({ score }) => score < MIN_SCORE)
      .map(({ score, index }) => `Supervisor ${item.supervisor}: punto «${CHECKLIST[index]}» con nota ${score}.`)
    return item.approved ? [] : [...lowPoints, ...item.comments.map((comment) => `Supervisor ${item.supervisor}: ${comment}`)]
  })
}
