import { Hono } from 'hono'
import { z } from 'zod'
import { consultationCandidates } from '../consultation/consultation.js'
import { listLeadStates, type LeadStage } from '../db/leadState.js'
import { listDemos, startDemo } from '../demos/demoJob.js'
import { brandColors } from '../demos/logoColors.js'
import { getLogo } from '../proposal/logos.js'

/** GET / → demos y negocios que pueden tener una · GET /colors/:leadId · POST / → generar. */

const requestSchema = z.object({
  leadId: z.number().int().positive(),
  colors: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(2),
})

/** Primero quien ya respondió; después a quien ya le escribimos o le vamos a escribir (aunque su mensaje se esté rehaciendo). */
const DEMO_STAGES: LeadStage[] = ['LISTO_PARA_ENVIAR', 'CONTACTADO', 'SEGUIMIENTO_PENDIENTE', 'SELECCIONADO', 'EN_REDACCION', 'EN_ESPERA']

function demoCandidates(): Array<{ leadId: number; business: string; replied: boolean }> {
  const replied = consultationCandidates().map((lead) => ({ ...lead, replied: true }))
  const others = listLeadStates()
    .filter((state) => DEMO_STAGES.includes(state.stage))
    .map((state) => ({ leadId: state.leadId, business: state.businessName, replied: false }))
  return [...replied, ...others]
}

export const demoRoutes = new Hono()
  .get('/', async (c) => c.json({ demos: await listDemos(), candidates: demoCandidates() }))
  // Colores precargados desde su logo (solo PNG); [] si no hay logo o no se pudo leer.
  .get('/colors/:leadId', async (c) => {
    const logo = await getLogo(Number(c.req.param('leadId')))
    return c.json({ hasLogo: logo !== null, colors: logo ? brandColors(logo.data) : [] })
  })
  .post('/', async (c) => {
    const parsed = requestSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ message: 'Elige el negocio y colores válidos (#RRGGBB).' }, 400)
    try {
      return c.json(await startDemo(parsed.data), 202)
    } catch (error) {
      return c.json({ message: error instanceof Error ? error.message : 'No se pudo crear la demo.' }, 500)
    }
  })
