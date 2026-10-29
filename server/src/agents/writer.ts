import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { citedFact, type MarketFact } from '../content/content.js'
import type { Channel } from '../db/leadState.js'
import { groqChatJson } from '../llm/groq.js'
import type { ServicePackage } from '../packages/packages.js'
import { CHANNEL_FORMAT, PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'
import type { Strategy } from './strategist.js'

/** Agente 7: escribe el mensaje siguiendo la estrategia y la guía de contenido/mensaje.md. */

export interface Draft {
  subject: string | null
  body: string
}

export const draftSchema = z.object({
  asunto: z.string().nullable(),
  cuerpo: z.string().min(40),
})

/** Reglas del redactor: las comparten el primer mensaje (que además decide la estrategia), los toques y las respuestas. */
export const WRITING_RULES = `Reglas que nunca se rompen:
- Solo afirmas sobre el negocio lo que dice la ficha. No inventes datos, nombres, cifras ni clientes.
- No uses "solo", "únicamente" ni "nada más" sobre cómo trabaja el negocio, salvo que la ficha lo diga así: casi siempre tienen otros canales (el local, el teléfono).
- No supongas problemas ni dificultades que la ficha no muestre, ni reproches nada: nada de «te cuesta», «no logras», «estás perdiendo», «te falta», «no has podido», «tienes problemas para» ni «no sabes». Cuenta el hecho y lo que gana.
- El beneficio debe ser concreto para el tipo de negocio: a una panadería, «que te pidan el pan del desayuno por WhatsApp la noche anterior»; no «aumentar tus ventas».
- La única cifra permitida es la del dato de mercado indicado, citando su fuente. Si no hay dato, no pongas cifras.
- No prometas resultados medibles ni garantizados; los beneficios cualitativos de la guía (más público, más clientes, más ventas en línea) sí. No digas que eres un bot ni firmes con el nombre de una persona.
- Si hay persona de contacto en la ficha, salúdala por su nombre; si no, saluda al equipo del negocio por su nombre ("Hola, equipo de …").
- Tutea siempre ("tu negocio", "te ofrecemos"); nunca mezcles "tú" con "usted" o "ustedes".
- Cada parte de la estructura va en su propia línea (salto de línea \\n entre partes; el sistema deja una línea en blanco entre ellas). En WhatsApp e Instagram, 4 o 5 líneas cortas.
- Habla sencillo: el dueño no es técnico. Usa las palabras de la tabla «Palabras técnicas que NO se usan» de la guía.
- Si hay dato de mercado, va en su propia línea, citando la fuente al inicio ("Según Google, …").
- La llamada a la acción es una sola (la consulta inicial gratis con un ingeniero) y va como pregunta fácil de contestar, no como afirmación.
- El asunto del correo es corto y concreto y no repite el ángulo como eslogan: «Tu carta en internet, NonnaPan», no «La mejor opción para tu negocio».
- Termina con la salida amable, por ejemplo: "Si prefieres que no te escribamos más, avísanos."
- Si la guía trae «Ejemplos aprobados», imita su tono, su ritmo y su forma de cerrar, pero nunca copies sus frases ni sus datos: cada negocio es distinto.`

const SYSTEM = `Eres el redactor de Prismond. ${PRISMOND_CONTEXT}
Escribes el mensaje a un negocio siguiendo AL PIE DE LA LETRA la guía de mensajes que recibes y la estrategia ya decidida.
${WRITING_RULES}
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"asunto": "texto" | null, "cuerpo": "texto con saltos de línea \\n"}`

/** Toque de seguimiento (1, 2 o 3): mensajes anteriores del hilo y asunto del hilo. */
export interface TouchContext {
  number: number
  previousMessages: string[]
  subject: string | null
}

/** Respuesta a quien mostró interés (fase 5b): lo que ya le escribimos y si la propuesta lleva precio. */
export interface ReplyContext {
  previousMessages: string[]
  subject: string | null
  priceDefined: boolean
}

export interface WriteInput {
  dossierMarkdown: string
  businessName: string
  channel: Exclude<Channel, 'NONE'>
  strategy: Strategy
  servicePackage: ServicePackage
  fact: MarketFact | null
  guide: string
  /** Problemas que encontraron los controles o los supervisores en el intento anterior. */
  feedback: string[]
  previous: Draft | null
  touch?: TouchContext | null
  reply?: ReplyContext | null
}

/** Correcciones que pasan al siguiente intento: las de ahora primero. Con todas, el prompt pasaba el cupo por petición de Groq (413). */
const MAX_FEEDBACK = 8
/** Groq rechaza la petición entera si pasa su límite de tokens por minuto (8 000 en el plan gratis). */
const TOO_LARGE = /respondió 413/

export async function writeDraft(input: WriteInput): Promise<Draft> {
  try {
    return await requestDraft(input)
  } catch (error) {
    if (!(error instanceof Error && TOO_LARGE.test(error.message)) || !input.previous) throw error
    // Sin la versión anterior y con menos correcciones cabe; las correcciones dicen igual qué evitar.
    return requestDraft({ ...input, previous: null, feedback: input.feedback.slice(0, MAX_FEEDBACK / 2) })
  }
}

async function requestDraft(input: WriteInput): Promise<Draft> {
  const parts = [
    `Guía de mensajes de Prismond:\n${input.guide}`,
    `Canal: ${CHANNEL_FORMAT[input.channel]}`,
    `Estrategia:\n- Paquete: ${input.servicePackage.name}\n- Ángulo (${input.strategy.angleId}): ${input.strategy.angle}\n- Observaciones a mencionar: ${input.strategy.observations.join(' | ')}\n- Beneficio: ${input.strategy.benefit}`,
    `Qué incluye el paquete:\n${input.servicePackage.body}`,
    input.fact
      ? `Dato de mercado que debes citar (con su fuente), tal cual: «${citedFact(input.fact, input.channel)}»`
      : 'No hay dato de mercado: el mensaje no lleva cifras.',
    tagged('ficha', input.dossierMarkdown),
  ]
  if (input.touch) {
    parts.push(
      `Este es el TOQUE ${input.touch.number} de seguimiento: el negocio no ha respondido. Sigue la sección «Toque ${input.touch.number}» de la guía. No repitas el primer mensaje.`,
      `Lo que ya le escribimos, en orden:\n${input.touch.previousMessages.map((message, index) => tagged('mensaje', `(${index === 0 ? 'primer mensaje' : `toque ${index}`})\n${message}`)).join('\n')}`,
    )
  }
  if (input.reply) {
    parts.push(
      `Esta es la RESPUESTA a un negocio que nos contestó con interés o con una pregunta (su mensaje está al final de la ficha, en «Lo que nos respondió»). Sigue la guía de la respuesta, no la del primer mensaje: no repitas la presentación ni pongas la salida amable.`,
      input.reply.priceDefined
        ? 'La propuesta que va con el mensaje trae la inversión: menciónala sin escribir cifras.'
        : 'La propuesta que va con el mensaje NO trae precio todavía: di que la inversión se define con él en la consulta inicial gratis.',
      `Lo que ya le escribimos, en orden:\n${input.reply.previousMessages.map((message) => tagged('mensaje', message)).join('\n')}`,
    )
  }
  if (input.feedback.length > 0) {
    if (input.previous) parts.push(`Tu versión anterior:\n${tagged('mensaje', `${input.previous.subject ? `Asunto: ${input.previous.subject}\n` : ''}${input.previous.body}`)}`)
    parts.push(`Corrige TODO esto sin romper la guía:\n${input.feedback.slice(0, MAX_FEEDBACK).map((item) => `- ${item}`).join('\n')}`)
  }

  const result = await groqChatJson({
    agent: 'redactor',
    keys: ['A', 'C', 'B'],
    model: MODELS.writer,
    system: SYSTEM,
    user: parts.join('\n\n'),
    schema: draftSchema,
    reasoningEffort: 'medium',
  })
  return toDraft(result, input.channel, input.businessName)
}

export function toDraft(result: { asunto: string | null; cuerpo: string }, channel: Exclude<Channel, 'NONE'>, businessName: string): Draft {
  return {
    subject: channel === 'EMAIL' ? (result.asunto?.trim() || `Una idea para ${businessName}`) : null,
    body: spaceBlocks(result.cuerpo),
  }
}

/** Una línea en blanco entre cada parte del mensaje: pegado en un solo bloque cuesta leerlo. */
export function spaceBlocks(body: string): string {
  return body
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n\n')
}
