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
Según la línea «Google Maps» de la ficha:
- si ya le va bien, el ángulo NO es que lo encuentren ni su perfil de Maps: ya lo encuentran. Es convertir esas visitas en pedidos o reservas con una web propia (o una tienda), donde vean la carta y pidan;
- si va bien encaminado, reconoce su buena nota y el ángulo es crecer: más reseñas (el paquete incluye una estrategia para conseguirlas) hacen que esos clientes contentos vuelvan y traigan a otros, y todos llegan a la página de ventas que le haremos;
- si tiene nota baja, no la menciones.
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"paquete": "id", "angulo": "...", "observaciones": ["..."], "beneficio": "...", "dato": "id" | null, "porque": "..."}`

export function aboutGoogleMaps(fact: MarketFact): boolean {
  return /google maps|perfil de empresa en google/i.test(`${fact.dato} ${fact.corto ?? ''} ${fact.fuente}`)
}

export async function planStrategy(
  dossierMarkdown: string,
  packages: ServicePackage[],
  allFacts: MarketFact[],
  suggestedPackage: string | null,
  strongGoogleMaps = false,
): Promise<Strategy> {
  // A quien ya le va bien en Google Maps no se le cita un dato sobre el perfil de Maps.
  const facts = strongGoogleMaps ? allFacts.filter((fact) => !aboutGoogleMaps(fact)) : allFacts
  const user = [
    `Paquetes:\n${packagesForPrompt(packages)}`,
    `Datos de mercado aprobados:\n${marketFactsForPrompt(facts)}`,
    suggestedPackage ? `El analista de valor sugirió el paquete «${suggestedPackage}»; puedes cambiarlo si otro encaja mejor.` : '',
    tagged('ficha', dossierMarkdown),
  ].filter(Boolean).join('\n\n')

  const result = await groqChatJson({
    agent: 'estratega',
    keys: ['A', 'C', 'B'],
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
