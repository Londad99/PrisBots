import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { marketFactsForPrompt, parseAngleIds, type MarketFact } from '../content/content.js'
import { groqChatJson } from '../llm/groq.js'
import { packagesForPrompt, type ServicePackage } from '../packages/packages.js'
import { PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'

/** Agente 6: decide qué ofrecer y desde qué ángulo, antes de escribir una palabra. */

export interface Strategy {
  packageId: string
  /** Id de la lista «Ángulos» de contenido/mensaje.md (se guarda para medir cuál responde mejor). */
  angleId: string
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
  anguloId: z.string().min(1),
  angulo: z.string().min(5),
  observaciones: z.array(z.string().min(5)).min(1).max(2),
  beneficio: z.string().min(5),
  dato: z.string().nullable(),
  porque: z.string().min(5),
})

const SYSTEM = `Eres el estratega comercial de Prismond. ${PRISMOND_CONTEXT}
Con la ficha de un negocio, decides el enfoque del primer mensaje:
- paquete: el id del paquete que mejor resuelve un problema real que aparece en la ficha;
- anguloId: UNO de los ids de la sección «Ángulos» de la guía (por ejemplo vitrina, empleado, busqueda, pedidos o clientes). Elige el que mejor encaje con la ficha;
- angulo: la idea central del mensaje en una frase, basada en el ángulo elegido;
- observaciones: 1 o 2 hechos concretos y verificables de la ficha que el mensaje mencionará (sin juicios, sin inventar, sin "solo" ni "únicamente" si la ficha no lo dice), cada una como frase natural en lenguaje sencillo (nunca "Campo: valor" copiado de la ficha) y sin enlaces;
- beneficio: qué ganaría ESTE negocio con el paquete, en una frase concreta para su tipo de negocio y sin cifras;
- dato: el id de un dato de mercado que encaje con el paquete, o null si ninguno encaja;
- porque: por qué este enfoque.
No supongas problemas ni dificultades que la ficha no muestre, ni reproches nada al negocio.
Según la línea «Google Maps» de la ficha:
- si ya le va bien, reconoce sin adular que tiene la confianza del público; el ángulo NO es que lo encuentren en Maps ni su perfil (ya lo encuentran). Es que su página haga que quien lo encuentra vea la carta, las fotos, el horario y cómo llegar, y termine yendo al local o pidiendo. También puede ser que lo encuentren más fácil por su nombre o por lo que vende;
- si va bien encaminado, reconoce su buena nota y el ángulo es crecer: más reseñas (el paquete incluye una estrategia para conseguirlas) hacen que esos clientes contentos vuelvan y traigan a otros;
- si tiene nota baja, no la menciones.
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"paquete": "id", "anguloId": "id", "angulo": "...", "observaciones": ["..."], "beneficio": "...", "dato": "id" | null, "porque": "..."}`

export function aboutGoogleMaps(fact: MarketFact): boolean {
  return /google maps|perfil de empresa en google/i.test(`${fact.dato} ${fact.corto ?? ''} ${fact.fuente}`)
}

export async function planStrategy(
  dossierMarkdown: string,
  packages: ServicePackage[],
  allFacts: MarketFact[],
  suggestedPackage: string | null,
  strongGoogleMaps: boolean,
  guide: string,
): Promise<Strategy> {
  // A quien ya le va bien en Google Maps no se le cita un dato sobre el perfil de Maps.
  const facts = strongGoogleMaps ? allFacts.filter((fact) => !aboutGoogleMaps(fact)) : allFacts
  const angleIds = parseAngleIds(guide)
  const user = [
    `Guía de mensajes (lee la sección «Ángulos»; elige uno de sus ids):\n${guide}`,
    `Ids de ángulos disponibles: ${angleIds.map((id) => `«${id}»`).join(', ')}.`,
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
  const angleId = angleIds.includes(result.anguloId) ? result.anguloId : (angleIds[0] ?? 'vitrina')
  return {
    packageId,
    angleId,
    angle: result.angulo,
    observations: result.observaciones,
    benefit: result.beneficio,
    marketFactId: fact?.id ?? null,
    reasoning: result.porque,
  }
}
