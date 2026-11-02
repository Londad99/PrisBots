import { MODELS } from '../config/models.js'
import { parseAngleIds, type MarketFact } from '../content/content.js'
import type { Channel } from '../db/leadState.js'
import { groqChatJson } from '../llm/groq.js'
import { packagesForPrompt, type ServicePackage } from '../packages/packages.js'
import { CHANNEL_FORMAT, PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'
import { factsFor, STRATEGY_RULES, strategySchema, toStrategy, type Strategy } from './strategist.js'
import type { MessageVariant } from './variants.js'
import { draftSchema, toDraft, WRITING_RULES, type Draft } from './writer.js'

/**
 * Primer mensaje en UNA llamada: decide el enfoque y lo escribe. Antes eran dos agentes
 * (estratega y redactor) que leían la misma ficha y la misma guía: el doble de tokens por lo mismo.
 * Los reintentos usan writeDraft con la estrategia ya decidida.
 */

const schema = strategySchema.extend(draftSchema.shape)

const SYSTEM = `Eres el redactor comercial de Prismond. ${PRISMOND_CONTEXT}
Con la ficha de un negocio, decides el enfoque del primer mensaje y lo escribes, siguiendo AL PIE DE LA LETRA la guía de mensajes.
${STRATEGY_RULES}
Después escribes el mensaje con ese enfoque.
${WRITING_RULES}
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"paquete": "id", "anguloId": "id", "angulo": "...", "observaciones": ["..."], "beneficio": "...", "dato": "id" | null, "porque": "...", "asunto": "texto" | null, "cuerpo": "texto con saltos de línea \\n"}`

export interface FirstMessageInput {
  dossierMarkdown: string
  businessName: string
  channel: Exclude<Channel, 'NONE'>
  packages: ServicePackage[]
  facts: MarketFact[]
  guide: string
  suggestedPackage: string | null
  strongGoogleMaps: boolean
  variant: MessageVariant
}

/** Los datos de mercado, solo para elegir el que irá en la respuesta: el primer mensaje no los cita. */
function factIds(facts: MarketFact[]): string {
  if (facts.length === 0) return 'No hay datos de mercado aprobados: dato = null.'
  return facts.map((fact) => `- [${fact.id}] paquetes: ${fact.paquetes.join(', ')}`).join('\n')
}

export async function writeFirstMessage(input: FirstMessageInput): Promise<{ strategy: Strategy; draft: Draft }> {
  const facts = factsFor(input.facts, input.strongGoogleMaps)
  const angleIds = parseAngleIds(input.guide)
  const user = [
    `Guía de mensajes de Prismond:\n${input.guide}`,
    `Ids de ángulos disponibles: ${angleIds.map((id) => `«${id}»`).join(', ')}.`,
    `Canal: ${CHANNEL_FORMAT[input.channel]}`,
    `Paquetes:\n${packagesForPrompt(input.packages)}`,
    `Ids de datos de mercado (para la respuesta; el primer mensaje no los cita):\n${factIds(facts)}`,
    input.suggestedPackage ? `El analista de valor sugirió el paquete «${input.suggestedPackage}»; puedes cambiarlo si otro encaja mejor.` : '',
    `El enfoque (paquete, ángulo, beneficio) es para cuando responda. El mensaje que escribes ahora es el PRIMERO, con la alternativa ${input.variant}: sigue la sección «Alternativa ${input.variant}» de la guía. No nombres el paquete, no cites datos ni ofrezcas la consulta.`,
    tagged('ficha', input.dossierMarkdown),
  ].filter(Boolean).join('\n\n')

  const result = await groqChatJson({
    agent: 'redactor',
    keys: ['A', 'C', 'B'],
    model: MODELS.writer,
    system: SYSTEM,
    user,
    schema,
    reasoningEffort: 'medium',
  })
  return {
    strategy: { ...toStrategy(result, { packages: input.packages, facts, angleIds, suggestedPackage: input.suggestedPackage }), variant: input.variant },
    draft: toDraft(result, input.channel, input.businessName),
  }
}
