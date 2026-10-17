import { Hono } from 'hono'
import { z } from 'zod'
import { finderJob, startFinderJob } from '../emailFinder/finderJob.js'
import { listRecords, type FinderRecord } from '../emailFinder/finderStore.js'
import type { JobState } from '../jobs/backgroundJob.js'

export interface EmailFinderResponse {
  job: JobState
  results: FinderRecord[]
}

const runSchema = z.object({ retryNotFound: z.boolean().default(false) })

export const emailFinderRoutes = new Hono()
  .get('/', async (c) => {
    const body: EmailFinderResponse = { job: finderJob.snapshot(), results: await listRecords() }
    return c.json(body)
  })
  .post('/run', async (c) => {
    const parsed = runSchema.safeParse(await c.req.json().catch(() => ({})))
    if (!parsed.success) return c.json({ message: 'Petición inválida' }, 400)
    if (!startFinderJob(parsed.data)) return c.json({ message: 'Ya hay una búsqueda en marcha' }, 409)
    return c.json(finderJob.snapshot(), 202)
  })
