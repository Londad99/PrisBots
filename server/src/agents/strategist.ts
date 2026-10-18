import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { marketFactsForPrompt, type MarketFact } from '../content/content.js'
import { groqChatJson } from '../llm/groq.js'
import { packagesForPrompt, type ServicePackage } from '../packages/packages.js'
import { PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'

/** Agente 6: decide qué ofrecer y desde qué ángulo, antes de escribir una palabra. */

export interface Strategy {
  packageId: string
  angle: string
  /** Hechos concretos de la investigación que el mensaje va a mencionar. */
  observations: string[]
  benefit: string
  /** Dato de mercado a citar (id de datos-de-mercado.md) o null. */
  marketFactId: string | null
  reasoning: string
}

const strategySchema = z.object({
  paquete: z.string(),
  angulo: z.string().min(5),
  observaciones: z.array(z.string().min(5)).min(1).max(2),
  beneficio: z.string().min(5),
  dato: z.string().nullable(),
  porque: z.string().min(5),
})

const SYSTEM = `Eres el estratega comercial de Prismond. ${PRISMOND_CONTEXT}
Con la ficha de un negocio, decides el enfoque del primer mensaje:
- paquete: el id del paquete que mejor resuelve un problema real que aparece en la ficha;
- angulo: la idea central del mensaje, en una frase;
- observaciones: 1 o 2 hechos concretos y verificables de la ficha que el mensaje mencionará (sin juicios, sin inventar, sin "solo" ni "únicamente" si la ficha no lo dice), cada una como frase natural en lenguaje sencillo (nunca "Campo: valor" copiado de la ficha) y sin enlaces;
- beneficio: qué ganaría ESTE negocio con el paquete, en una frase y sin cifras;
- dato: el id de un dato de mercado que encaje con el paquete, o null si ninguno encaja;
- porque: por qué este enfoque.
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"paquete": "id", "angulo": "...", "observaciones": ["..."], "beneficio": "...", "dato": "id" | null, "porque": "..."}`

export async function planStrategy(
  dossierMarkdown: string,
  packages: ServicePackage[],
  facts: MarketFact[],
  suggestedPackage: string | null,
): Promise<Strategy> {
  const user = [
    `Paquetes:\n${packagesForPrompt(packages)}`,
    `Datos de mercado aprobados:\n${marketFactsForPrompt(facts)}`,
    suggestedPackage ? `El analista de valor sugirió el paquete «${suggestedPackage}»; puedes cambiarlo si otro encaja mejor.` : '',
    tagged('ficha', dossierMarkdown),
  ].filter(Boolean).join('\n\n')

  const result = await groqChatJson({
    agent: 'estratega',
    keys: ['A', 'C'],
    model: MODELS.strategist,
    system: SYSTEM,
    user,
    schema: strategySchema,
    reasoningEffort: 'medium',
  })
  const packageId = packages.some((pack) => pack.id === result.paquete) ? result.paquete : (suggestedPackage ?? packages[0]?.id ?? '')
  // El dato con cifra es lo que da credibilidad (contenido/mensaje.md): si el paquete tiene uno, se usa.
  const fact =
    facts.find((item) => item.id === result.dato && item.paquetes.includes(packageId)) ??
    facts.find((item) => item.paquetes.includes(packageId))
  return {
    packageId,
    angle: result.angulo,
    observations: result.observaciones,
    benefit: result.beneficio,
    marketFactId: fact?.id ?? null,
    reasoning: result.porque,
  }
}
