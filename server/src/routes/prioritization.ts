import { Hono } from 'hono'
import { z } from 'zod'
import { listLeadStates, type LeadState } from '../db/leadState.js'
import type { JobState } from '../jobs/backgroundJob.js'
import { loadAllPackages, PackageError } from '../packages/packages.js'
import { currentQuotas, prioritizationJob, startPrioritization } from '../prioritization/prioritizationJob.js'
import type { DailyQuotas } from '../prioritization/rules.js'

export interface PrioritizationResponse {
  job: JobState
  quotas: DailyQuotas
  /** id → nombre de los paquetes, para mostrar el probable de cada negocio. */
  packages: Record<string, string>
  packagesError: string | null
  leads: LeadState[]
}

const runSchema = z.object({ forceRescore: z.boolean().default(false) })

export const prioritizationRoutes = new Hono()
  .get('/', async (c) => {
    let packages: Record<string, string> = {}
    let packagesError: string | null = null
    try {
      packages = Object.fromEntries((await loadAllPackages()).map((pack) => [pack.id, pack.name]))
    } catch (error) {
      packagesError = error instanceof PackageError ? error.message : 'No se pudieron leer los paquetes.'
    }
    const body: PrioritizationResponse = {
      job: prioritizationJob.snapshot(),
      quotas: await currentQuotas(),
      packages,
      packagesError,
      leads: listLeadStates(),
    }
    return c.json(body)
  })
  .post('/run', async (c) => {
    const parsed = runSchema.safeParse(await c.req.json().catch(() => ({})))
    if (!parsed.success) return c.json({ message: 'Petición inválida' }, 400)
    if (!startPrioritization(parsed.data)) return c.json({ message: 'Ya hay una priorización en marcha' }, 409)
    return c.json(prioritizationJob.snapshot(), 202)
  })
