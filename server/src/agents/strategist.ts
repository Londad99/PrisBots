import { z } from 'zod'
import type { MarketFact } from '../content/content.js'
import type { ServicePackage } from '../packages/packages.js'
import type { MessageVariant } from './variants.js'

/**
 * La estrategia del primer mensaje: qué ofrecer y desde qué ángulo. Desde el 2026-10-25 la decide
 * el redactor en la misma llamada en que escribe (agents/firstMessage.ts); aquí quedan las reglas,
 * el esquema y la normalización, que el código no deja al modelo.
 */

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
  /** Alternativa del primer mensaje (agents/variants.ts). Los redactados antes del 2026-11-01 no la tienen. */
  variant?: MessageVariant
}

export const strategySchema = z.object({
  paquete: z.string(),
  anguloId: z.string().min(1),
  angulo: z.string().min(5),
  observaciones: z.array(z.string().min(5)).min(1).max(2),
  beneficio: z.string().min(5),
  dato: z.string().nullable(),
  porque: z.string().min(5),
})

export const STRATEGY_RULES = `Antes de escribir decides el enfoque:
- paquete: el id del paquete que mejor resuelve algo real que aparece en la ficha;
- anguloId: UNO de los ids de la sección «Ángulos» de la guía. Elige el que mejor encaje con la ficha;
- angulo: la idea central del mensaje en una frase, basada en el ángulo elegido;
- observaciones: 1 o 2 hechos concretos y verificables de la ficha que el mensaje mencionará (sin juicios, sin inventar, sin "solo" ni "únicamente" si la ficha no lo dice), cada una como frase natural en lenguaje sencillo (nunca "Campo: valor" copiado de la ficha) y sin enlaces;
- beneficio: qué ganaría ESTE negocio con el paquete, en una frase concreta para su tipo de negocio y sin cifras;
- dato: el id de un dato de mercado que encaje con el paquete, o null si ninguno encaja;
- porque: por qué este enfoque, en una frase.
Según la línea «Google Maps» de la ficha:
- si ya le va bien, reconoce sin adular que tiene la confianza del público; el ángulo NO es que lo encuentren en Maps ni su perfil (ya lo encuentran). Es que su página haga que quien lo encuentra vea la carta, las fotos, el horario y cómo llegar, y termine yendo al local o pidiendo. También puede ser que lo encuentren más fácil por su nombre o por lo que vende;
- si va bien encaminado, reconoce su buena nota y el ángulo es crecer: más reseñas (el paquete incluye una estrategia para conseguirlas) hacen que esos clientes contentos vuelvan y traigan a otros;
- si tiene nota baja, no la menciones.`

export function aboutGoogleMaps(fact: MarketFact): boolean {
  return /google maps|perfil de empresa en google/i.test(`${fact.dato} ${fact.corto ?? ''} ${fact.fuente}`)
}

/** A quien ya le va bien en Google Maps no se le cita un dato sobre el perfil de Maps. */
export function factsFor(allFacts: MarketFact[], strongGoogleMaps: boolean): MarketFact[] {
  return strongGoogleMaps ? allFacts.filter((fact) => !aboutGoogleMaps(fact)) : allFacts
}

/** Lo que decide el código: el paquete existe, el ángulo es de la lista y el dato es de ese paquete. */
export function toStrategy(
  result: z.infer<typeof strategySchema>,
  context: { packages: ServicePackage[]; facts: MarketFact[]; angleIds: string[]; suggestedPackage: string | null },
): Strategy {
  const { packages, facts, angleIds, suggestedPackage } = context
  const packageId = packages.some((pack) => pack.id === result.paquete) ? result.paquete : (suggestedPackage ?? packages[0]?.id ?? '')
  // El dato con cifra es lo que da credibilidad (contenido/mensaje.md): si el paquete tiene uno, se usa.
  const fact =
    facts.find((item) => item.id === result.dato && item.paquetes.includes(packageId)) ??
    facts.find((item) => item.paquetes.includes(packageId))
  return {
    packageId,
    angleId: angleIds.includes(result.anguloId) ? result.anguloId : (angleIds[0] ?? 'vitrina'),
    angle: result.angulo,
    observations: result.observaciones,
    benefit: result.beneficio,
    marketFactId: fact?.id ?? null,
    reasoning: result.porque,
  }
}
