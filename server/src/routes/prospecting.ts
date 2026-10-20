import { Hono } from 'hono'
import { z } from 'zod'
import { getProspectLead, listProspectLeads, saveProspectLead, type ProspectLead } from '../db/prospectLeads.js'
import { recentProspectSearches, type ProspectSearchLog } from '../db/prospectLog.js'
import type { JobState } from '../jobs/backgroundJob.js'
import { discardLead } from '../prospecting/crmInvestigation.js'
import { DEFAULT_BATCH, investigateJob, startInvestigation } from '../prospecting/investigateJob.js'
import { previewProspecting, prospectJob, startProspecting, type ProspectPreview } from '../prospecting/prospectJob.js'

export interface ProspectingResponse {
  job: JobState
  /** null si no se pudo leer el CRM; el motivo va en previewError. */
  preview: ProspectPreview | null
  previewError: string | null
  recent: ProspectSearchLog[]
  investigation: {
    job: JobState
    doubts: ProspectLead[]
    results: ProspectLead[]
  }
}

const investigateSchema = z.object({ limit: z.number().int().min(1).max(50).default(DEFAULT_BATCH) })

function leadIdParam(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

export const prospectingRoutes = new Hono()
  .get('/', async (c) => {
    let preview: ProspectPreview | null = null
    let previewError: string | null = null
    // Mientras corre algo no se vuelve a leer el CRM: el progreso basta.
    if (!prospectJob.snapshot().running && !investigateJob.snapshot().running) {
      try {
        preview = await previewProspecting()
      } catch (error) {
        previewError = error instanceof Error ? error.message : 'No se pudo leer el CRM.'
      }
    }
    const body: ProspectingResponse = {
      job: prospectJob.snapshot(),
      preview,
      previewError,
      recent: recentProspectSearches(),
      investigation: {
        job: investigateJob.snapshot(),
        doubts: listProspectLeads(['DUDOSO']),
        results: listProspectLeads(['LISTO', 'DESCARTADO', 'ERROR'], 40),
      },
    }
    return c.json(body)
  })
  .post('/run', (c) => {
    if (!startProspecting()) return c.json({ message: 'Ya hay una búsqueda en marcha' }, 409)
    return c.json(prospectJob.snapshot(), 202)
  })
  .post('/investigate', async (c) => {
    const parsed = investigateSchema.safeParse(await c.req.json().catch(() => ({})))
    if (!parsed.success) return c.json({ message: 'Petición inválida' }, 400)
    if (!startInvestigation({ limit: parsed.data.limit })) return c.json({ message: 'Ya hay una investigación en marcha' }, 409)
    return c.json(investigateJob.snapshot(), 202)
  })
  // Un dudoso que decides seguir: se investiga sin el filtro de rubro.
  .post('/doubts/:leadId/continue', (c) => {
    const leadId = leadIdParam(c.req.param('leadId'))
    if (!leadId || getProspectLead(leadId)?.outcome !== 'DUDOSO') return c.json({ message: 'Ese negocio no está en Dudosos.' }, 404)
    if (!startInvestigation({ limit: 1, leadIds: [leadId], force: true })) return c.json({ message: 'Ya hay una investigación en marcha' }, 409)
    return c.json(investigateJob.snapshot(), 202)
  })
  .post('/doubts/:leadId/discard', async (c) => {
    const leadId = leadIdParam(c.req.param('leadId'))
    const doubt = leadId ? getProspectLead(leadId) : null
    if (!leadId || doubt?.outcome !== 'DUDOSO') return c.json({ message: 'Ese negocio no está en Dudosos.' }, 404)
    const note = `Dudoso descartado a mano: ${doubt.reason}`
    await discardLead(leadId, 'OTRO', note)
    saveProspectLead({ ...doubt, outcome: 'DESCARTADO', reason: note.slice(0, 300) })
    return c.json({ ok: true })
  })
