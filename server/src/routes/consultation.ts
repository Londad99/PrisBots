import { Hono } from 'hono'
import { consultationCandidates, consultationFor } from '../consultation/consultation.js'

/** GET / → negocios con consulta por preparar · GET /:leadId → su guía con lo que ya sabemos. */
export const consultationRoutes = new Hono()
  .get('/', (c) => c.json(consultationCandidates()))
  .get('/:leadId', async (c) => {
    const leadId = Number(c.req.param('leadId'))
    if (!Number.isInteger(leadId) || leadId <= 0) return c.json({ message: 'Id inválido' }, 400)
    const consultation = await consultationFor(leadId)
    return consultation ? c.json(consultation) : c.json({ message: 'Ese negocio no está en PrisBots.' }, 404)
  })
