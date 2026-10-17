import { Hono } from 'hono'
import { z } from 'zod'
import { getJobState, startFinderJob, type FinderJobState } from '../contact/finderJob.js'
import { listRecords, type FinderRecord } from '../contact/finderStore.js'

export interface ContactFinderResponse {
  job: FinderJobState
  results: FinderRecord[]
}

const runSchema = z.object({ retryNotFound: z.boolean().default(false) })

export const contactFinderRoutes = new Hono()
  .get('/', async (c) => {
    const body: ContactFinderResponse = { job: getJobState(), results: await listRecords() }
    return c.json(body)
  })
  .post('/run', async (c) => {
    const parsed = runSchema.safeParse(await c.req.json().catch(() => ({})))
    if (!parsed.success) return c.json({ message: 'Petición inválida' }, 400)
    if (!startFinderJob(parsed.data)) return c.json({ message: 'Ya hay una búsqueda en marcha' }, 409)
    return c.json(getJobState(), 202)
  })
