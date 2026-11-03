import { Hono } from 'hono'
import { z } from 'zod'
import { addDeposit, labsReports, nicheLeads, removeDeposit } from '../labs/labs.js'
import { loadAllPackages, NICHE_STATES, PackageError, saveNicheState, type Niche } from '../packages/packages.js'

/** Pestaña «Labs»: cómo va la prueba de cada nicho, sus anticipos y su etapa. Solo para ti. */

const depositSchema = z.object({
  business: z.string().trim().min(1, 'Escribe el negocio').max(120),
  amountCop: z.number().int().positive('El monto tiene que ser mayor que cero').max(1_000_000_000).nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa una fecha AAAA-MM-DD'),
})
const stateSchema = z.object({ state: z.enum(NICHE_STATES) })

function invalid(error: z.ZodError): Response {
  const fieldErrors: Record<string, string> = {}
  for (const issue of error.issues) fieldErrors[issue.path.join('.')] ??= issue.message
  return Response.json({ message: 'Hay datos inválidos', fieldErrors }, { status: 400 })
}

async function findNiche(id: string) {
  return (await loadAllPackages()).find((pack): pack is typeof pack & { niche: Niche } => pack.id === id && pack.niche !== null) ?? null
}

async function isNiche(id: string): Promise<boolean> {
  return (await findNiche(id)) !== null
}

export const labsRoutes = new Hono()
  .get('/', async (c) => c.json(await labsReports()))
  .get('/:id/leads', async (c) => {
    const niche = await findNiche(c.req.param('id'))
    if (!niche) return c.json({ message: 'Ese nicho no existe.' }, 404)
    return c.json(await nicheLeads(niche))
  })
  .post('/:id/deposits', async (c) => {
    if (!(await isNiche(c.req.param('id')))) return c.json({ message: 'Ese nicho no existe.' }, 404)
    const parsed = depositSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(parsed.error)
    return c.json(addDeposit(c.req.param('id'), parsed.data), 201)
  })
  .post('/:id/deposits/:depositId/remove', (c) =>
    removeDeposit(c.req.param('id'), c.req.param('depositId')) ? c.json({ ok: true }) : c.json({ message: 'Ese anticipo no existe.' }, 404))
  .put('/:id/state', async (c) => {
    const parsed = stateSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(parsed.error)
    try {
      await saveNicheState(c.req.param('id'), parsed.data.state)
      return c.json({ ok: true })
    } catch (error) {
      if (error instanceof PackageError) return c.json({ message: error.message }, 404)
      throw error
    }
  })
