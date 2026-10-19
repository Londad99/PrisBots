import { Hono } from 'hono'
import { recentProspectSearches, type ProspectSearchLog } from '../db/prospectLog.js'
import type { JobState } from '../jobs/backgroundJob.js'
import { previewProspecting, prospectJob, startProspecting, type ProspectPreview } from '../prospecting/prospectJob.js'

export interface ProspectingResponse {
  job: JobState
  /** null si no se pudo leer el CRM; el motivo va en previewError. */
  preview: ProspectPreview | null
  previewError: string | null
  recent: ProspectSearchLog[]
}

export const prospectingRoutes = new Hono()
  .get('/', async (c) => {
    let preview: ProspectPreview | null = null
    let previewError: string | null = null
    // Mientras corre una tanda no se vuelve a leer el CRM: el progreso basta.
    if (!prospectJob.snapshot().running) {
      try {
        preview = await previewProspecting()
      } catch (error) {
        previewError = error instanceof Error ? error.message : 'No se pudo leer el CRM.'
      }
    }
    const body: ProspectingResponse = { job: prospectJob.snapshot(), preview, previewError, recent: recentProspectSearches() }
    return c.json(body)
  })
  .post('/run', (c) => {
    if (!startProspecting()) return c.json({ message: 'Ya hay una búsqueda en marcha' }, 409)
    return c.json(prospectJob.snapshot(), 202)
  })
