import { z } from 'zod'
import { MODELS } from '../config/models.js'
import { groqChatJson } from '../llm/groq.js'
import { PRISMOND_CONTEXT, tagged, UNTRUSTED_DATA_RULE } from './prompts.js'
import type { ResearchDraft } from './researchAnalyst.js'

/**
 * Agente 6 del bot prospector (fase 7b): otra familia de modelos revisa la investigación
 * contra la ficha. Lo que no esté en la ficha es un problema.
 */

const schema = z.object({
  aprobado: z.boolean(),
  problemas: z.array(z.string()).max(8),
})

const SYSTEM = `Eres supervisor de calidad del equipo de prospección de Prismond. ${PRISMOND_CONTEXT}
Revisas la investigación que escribió un analista sobre un negocio, comparándola con la ficha.
Señala como problema:
- cualquier dato que no esté en la ficha ni en el análisis (seguidores, horarios, precios, años, reseñas inventadas, cosas de su Instagram por dentro);
- «tieneWeb» true cuando el enlace no es una web propia, o fortalezas y debilidades de una web que no existe;
- decir que el negocio no aparece en Google o en Google Maps: el equipo lo encontró ahí;
- «solo», «únicamente» o «nada más» sobre cómo vende el negocio;
- un nivel de oportunidad que no se sostiene con la ficha;
- un paquete que no encaja con lo que se ve del negocio;
- frases confusas o con jerga técnica.
Los canales supuestos por el rubro están permitidos si notasCanales lo dice.
Aprueba solo si no hay ningún problema. Cada problema, en una frase corta y accionable.
${UNTRUSTED_DATA_RULE}
Responde solo JSON: {"aprobado": true|false, "problemas": ["…"]}`

export async function superviseResearch(fichaMarkdown: string, draft: ResearchDraft): Promise<string[]> {
  const result = await groqChatJson({
    agent: 'supervisor-prospeccion',
    keys: ['B', 'C', 'A'],
    model: MODELS.researchSupervisor,
    system: SYSTEM,
    user: [tagged('ficha', fichaMarkdown), `Investigación:\n${tagged('datos', JSON.stringify(draft, null, 1))}`].join('\n\n'),
    schema,
  })
  // Decide el código: «aprobado» con problemas listados no es una aprobación.
  return result.aprobado && result.problemas.length === 0 ? [] : result.problemas.length > 0 ? result.problemas : ['El supervisor no aprobó la investigación.']
}
