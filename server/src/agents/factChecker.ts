import { z } from 'zod'
import { MODELS } from '../config/models.js'
import type { MarketFact } from '../content/content.js'
import { groqChatJson } from '../llm/groq.js'
import type { ServicePackage } from '../packages/packages.js'
import { PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'
import type { Draft } from './writer.js'

/**
 * Agente 8: nada inventado. Lo que se dice del NEGOCIO debe salir de su ficha y las cifras,
 * del dato de mercado aprobado. Lo que el paquete hace o permite puede contarse, siempre
 * que no prometa resultados concretos.
 */

const claimSchema = z.object({
  texto: z.string(),
  tipo: z.enum(['negocio', 'paquete', 'cifra', 'prismond']),
  respaldada: z.boolean(),
  motivo: z.string().default(''),
})

const resultSchema = z.object({ afirmaciones: z.array(claimSchema) })

const SYSTEM = `Eres el verificador de hechos de Prismond. ${PRISMOND_CONTEXT}
Extrae del mensaje cada afirmación de hecho y clasifícala:
- "negocio": algo que se dice del negocio (qué tiene, qué no tiene, cómo trabaja). Está respaldada solo si sale de la ficha.
- "paquete": lo que el paquete incluye, hace o permite. Los beneficios cualitativos están respaldados aunque no estén escritos tal cual: aparecer en Google, más visibilidad, más público, más clientes, más ventas en línea, más visitas al local, recibir pedidos sin depender del chat. NO está respaldada si es medible o garantizada ("duplicarás tus ventas", "tendrás 100 clientes más", "garantizamos…").
- "cifra": cualquier número, porcentaje o estadística. Está respaldada solo si es el dato de mercado aprobado y cita su fuente.
- "prismond": la presentación de Prismond o la consulta inicial gratis con un ingeniero. Siempre respaldada.
Saludos, preguntas y frases de cortesía no son afirmaciones.
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"afirmaciones": [{"texto": "...", "tipo": "negocio" | "paquete" | "cifra" | "prismond", "respaldada": true | false, "motivo": "si no está respaldada, por qué"}]}`

/** Devuelve los problemas encontrados (vacío = todo está respaldado). */
export async function checkFacts(
  draft: Draft,
  dossierMarkdown: string,
  servicePackage: ServicePackage,
  fact: MarketFact | null,
): Promise<string[]> {
  const user = [
    tagged('ficha', dossierMarkdown),
    `Paquete ofrecido: ${servicePackage.name}\n${servicePackage.body}`,
    fact
      ? `Dato de mercado aprobado (puede citarse completo o en esta versión corta): «${fact.dato}» / «${fact.corto ?? fact.dato}» — ${fact.fuente}`
      : 'No hay dato de mercado aprobado para este mensaje.',
    tagged('mensaje', `${draft.subject ? `Asunto: ${draft.subject}\n` : ''}${draft.body}`),
  ].join('\n\n')

  const result = await groqChatJson({
    agent: 'verificador-hechos',
    keys: ['C', 'B', 'A'],
    model: MODELS.factChecker,
    system: SYSTEM,
    user,
    schema: resultSchema,
  })
  return result.afirmaciones
    .filter((claim) => !claim.respaldada && claim.tipo !== 'prismond')
    .map((claim) => `Afirmación no respaldada (${claim.tipo}): «${claim.texto}»${claim.motivo ? `. ${claim.motivo}` : ''}`)
}
