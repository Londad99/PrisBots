import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { citedFact, type MarketFact } from '../content/content.js'
import type { Channel } from '../db/leadState.js'
import { groqChatJson } from '../llm/groq.js'
import type { ServicePackage } from '../packages/packages.js'
import { CHANNEL_FORMAT, PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'
import type { MessageVariant } from './variants.js'
import type { Draft } from './writer.js'

/**
 * Revisor único (desde el 2026-10-25). Antes eran tres llamadas (verificador de hechos y dos
 * supervisores) que juzgaban casi lo mismo: aprobaban con 5/5 mensajes flojos y gastaban el cupo
 * rechazando por detalles. Lo que se puede comprobar con reglas ya lo hizo el QA en código: el
 * revisor solo juzga lo que una regla no ve. Es de otra familia que el redactor y tiene su propio cupo.
 */

export const CHECKLIST = [
  'Todo lo que dice del negocio sale de la ficha: nada inventado.',
  'No supone problemas ni dificultades que la ficha no muestre, y no le reprocha nada al negocio.',
  'Hace lo que pide la guía para este mensaje (la alternativa, el toque o la respuesta) y tiene sentido para ESTE negocio, según su ficha y su línea «Google Maps».',
  'Lo que dice es concreto para ESTE negocio y su tipo de negocio, no genérico («aumentar tus ventas» no vale).',
  'Suena natural y cálido, como lo escribiría una persona, con ortografía y tildes perfectas.',
  'Cierra con una sola pregunta fácil de contestar: la que pide la guía para este mensaje.',
  'Sin precios, sin resultados medibles o garantizados y sin cifras aparte de su nota y reseñas de Google o del dato de mercado aprobado.',
] as const

/** Nota mínima en los puntos que protegen al negocio y a la marca: nada inventado, sin reproches, sin precios. */
export const MIN_SCORE = 4
/**
 * En los de estilo (enfoque, beneficio, tono y cierre) basta un 3. Todos los mensajes siguen la
 * misma estructura a propósito, y con 4 el revisor tumbaba 1 de cada 3 por «suena a plantilla» (2026-10-28).
 */
export const MIN_STYLE_SCORE = 3
const STYLE_POINTS = new Set([2, 3, 4, 5])

export function minScoreFor(index: number): number {
  return STYLE_POINTS.has(index) ? MIN_STYLE_SCORE : MIN_SCORE
}

/** Comentarios del revisor que pasan al siguiente intento: más, y el prompt del redactor no cabe en el cupo de Groq. */
const MAX_COMMENTS = 3

export interface Review {
  /** «comercial» y «marca» quedan en los mensajes redactados antes del revisor único. */
  supervisor: 'revisor' | 'comercial' | 'marca'
  approved: boolean
  /** Nota de 1 a 5 por punto de la lista. */
  scores: number[]
  comments: string[]
}

export const reviewSchema = z.object({
  inventado: z.array(z.string()).default([]),
  notas: z.array(z.number().int().min(1).max(5)).length(CHECKLIST.length),
  comentarios: z.array(z.string()).default([]),
})

const SYSTEM = `Eres el revisor de Prismond. ${PRISMOND_CONTEXT}
Un mensaje a un negocio pasó ya las reglas automáticas (largo, palabras prohibidas, salida amable, tuteo). Tú juzgas lo que una regla no ve:
${CHECKLIST.map((item, index) => `${index + 1}. ${item}`).join('\n')}
Califica cada punto de 1 a 5 (5 = impecable, 3 = correcto y enviable, 2 o menos = hay que cambiarlo). Todos los mensajes siguen la misma estructura a propósito: eso no baja la nota. Baja la nota si el enfoque o el beneficio no encajan con ESTE negocio, no por parecerse a otros mensajes.
En «inventado», copia cada frase que afirme algo del negocio que no está en la ficha, o una cifra que no es el dato aprobado. Lo que el paquete incluye o permite (la página con carta, fotos, horario, ubicación, botón de WhatsApp o de reservas) no es inventado, siempre que no prometa resultados medibles.
En «comentarios», solo lo que hay que cambiar, en frases cortas y accionables (máximo 3); no comentes lo que está bien.
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"inventado": ["..."], "notas": [${CHECKLIST.length} enteros de 1 a 5, en orden], "comentarios": ["..."]}`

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
  /** Primer mensaje: la alternativa que le tocó. */
  variant?: MessageVariant | null
}

function situation(input: ReviewInput): string {
  if (input.reply) {
    return 'Es la RESPUESTA a un negocio que nos contestó con interés o con una pregunta (su mensaje está al final de la ficha). Debe responder lo que preguntó sin inventar, presentar la propuesta que va con el mensaje (sin escribir precios) e invitar a la consulta. Mencionar que la propuesta trae la inversión, sin cifras, está bien.'
  }
  const noOffer = 'No nombra el paquete, ni cita datos de mercado, ni ofrece la consulta: eso va cuando responda, y está bien que no lo haga.'
  if (input.touch) {
    return `Es el TOQUE ${input.touch} de seguimiento (no respondió antes): corto, trae algo nuevo y no repite el primer mensaje. ${noOffer}${input.touch === 3 ? ' Es una despedida sin pregunta: califica el punto 6 con 5 si no presiona.' : ''}`
  }
  return `Es el PRIMER mensaje a este negocio${input.variant ? `, con la alternativa ${input.variant} de la guía` : ''}: corto, solo abre la conversación. ${noOffer}`
}

/** El paquete y el dato solo importan en la respuesta: el primer mensaje y los toques no los nombran. */
function offerContext(input: ReviewInput): string[] {
  if (!input.reply) return []
  return [
    `Paquete ofrecido: ${input.servicePackage.name}\n${input.servicePackage.body}`,
    input.fact
      ? `Dato de mercado aprobado: «${citedFact(input.fact, input.channel)}» — ${input.fact.fuente}`
      : 'No hay dato de mercado aprobado: el mensaje no debe llevar cifras de mercado.',
  ]
}

export async function reviewDraft(input: ReviewInput): Promise<Review> {
  const user = [
    `Guía de mensajes de Prismond:\n${input.guide}`,
    `Canal: ${CHANNEL_FORMAT[input.channel]}`,
    situation(input),
    ...offerContext(input),
    tagged('ficha', input.dossierMarkdown),
    tagged('mensaje', `${input.draft.subject ? `Asunto: ${input.draft.subject}\n` : ''}${input.draft.body}`),
  ].join('\n\n')

  const result = await groqChatJson({ agent: 'revisor', keys: ['C', 'B', 'A'], model: MODELS.reviewer, system: SYSTEM, user, schema: reviewSchema })
  return toReview(result)
}

/** Lo que la página va a tener: del paquete, no un dato del negocio. */
const PACKAGE_FEATURE = /horario|carta|men[uú]|reserv|pedid|domicili|whatsapp|foto|galer[ií]a|ubicaci[oó]n|mapa|c[oó]mo llegar|bot[oó]n|enlace/i
/** La frase habla de la página o de lo que tendrá, no de cómo es hoy el negocio. */
const ABOUT_THE_PAGE = /p[aá]gina|web|tendr[aá]s|podr[aá]n?|mostrar|muestr|incluye/i

/**
 * El revisor a veces marca como inventado lo que ofrece el paquete («horario», «reservar»): eso
 * tumbaba mensajes con todas las notas en 4 y 5. Se ignora si no trae cifras y es una palabra
 * suelta del paquete o una frase sobre la página; un dato del negocio inventado sigue contando.
 */
export function isPackageFeature(claim: string): boolean {
  if (/\d/.test(claim) || !PACKAGE_FEATURE.test(claim)) return false
  return claim.trim().split(/\s+/).length <= 3 || ABOUT_THE_PAGE.test(claim)
}

/** Decide el código por las notas y lo inventado: los modelos a veces dicen «aprobado» con un 2. */
export function toReview(result: z.infer<typeof reviewSchema>): Review {
  const invented = result.inventado.filter((claim) => !isPackageFeature(claim)).map((claim) => `No está en la ficha: «${claim}». Quítalo o cámbialo por un hecho de la ficha.`)
  const approved = invented.length === 0 && result.notas.every((score, index) => score >= minScoreFor(index))
  return { supervisor: 'revisor', approved, scores: result.notas, comments: approved ? [] : [...invented, ...result.comentarios.slice(0, MAX_COMMENTS)] }
}

/** Lo que el revisor pide cambiar, para el siguiente intento del redactor. */
export function feedbackFrom(review: Review): string[] {
  if (review.approved) return []
  const lowPoints = review.scores
    .map((score, index) => ({ score, index }))
    .filter(({ score, index }) => score < minScoreFor(index))
    .map(({ score, index }) => `Revisor: punto «${CHECKLIST[index]}» con nota ${score}.`)
  return [...lowPoints, ...review.comments.map((comment) => `Revisor: ${comment}`)]
}
