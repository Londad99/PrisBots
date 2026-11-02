import { Hono } from 'hono'
import { z } from 'zod'
import { loadAllPackages, PackageError, savePackage, type ServicePackage } from '../packages/packages.js'
import { loadTerms, saveTerms, type CommercialTerms } from '../packages/terms.js'

/** Pestaña «Paquetes»: lo que vende Prismond y a qué precio. Tú editas; la operadora solo lee. */

export interface PackagesResponse {
  packages: ServicePackage[]
  terms: CommercialTerms
}

const price = z.number().int().positive('El precio tiene que ser mayor que cero').max(1_000_000_000).nullable()
const text = (max: number) => z.string().trim().max(max)
const optionalText = (max: number) => text(max).transform((value) => value || null).nullable()
const lines = z.array(text(300)).max(30).transform((items) => items.filter(Boolean))

const packageSchema = z
  .object({
    name: text(80).min(1, 'Escribe el nombre'),
    setupPriceCop: price,
    monthlyPriceCop: price,
    monthlyPriceMaxCop: price,
    priceNote: optionalText(600),
    offer: optionalText(600),
    options: z
      .array(
        z
          .object({
            name: text(60).min(1, 'Falta el nombre de la opción'),
            setupPriceCop: price,
            monthlyPriceCop: price,
            minMonths: z.number().int().positive('Los meses tienen que ser más de cero').max(60).nullable(),
            detail: text(400).min(1, 'Falta qué incluye la opción'),
          })
          .refine((option) => option.setupPriceCop !== null || option.monthlyPriceCop !== null, 'Cada opción necesita un precio'),
      )
      .max(6)
      .default([]),
    extras: z.array(z.object({ name: text(80).min(1, 'Falta el nombre del extra'), priceCop: price.unwrap() })).max(10).default([]),
    idealFor: lines.refine((items) => items.length > 0, 'Escribe al menos un tipo de negocio ideal'),
    notRecommendedIf: lines,
    body: text(8_000).min(1, 'Escribe lo que incluye'),
  })
  .refine((data) => data.monthlyPriceMaxCop === null || (data.monthlyPriceCop !== null && data.monthlyPriceMaxCop > data.monthlyPriceCop), {
    message: 'El tope tiene que ser mayor que la mensualidad',
    path: ['monthlyPriceMaxCop'],
  })

const termsSchema = z.object({
  modalities: z
    .array(z.object({ name: text(60).min(1, 'Falta el nombre'), whatItIs: text(400).min(1, 'Falta qué es'), conditions: text(400).min(1, 'Faltan las condiciones') }))
    .max(10),
  conditions: lines,
})

function invalid(error: z.ZodError): Response {
  const fieldErrors: Record<string, string> = {}
  for (const issue of error.issues) fieldErrors[issue.path.join('.')] ??= issue.message
  return Response.json({ message: 'Hay datos inválidos', fieldErrors }, { status: 400 })
}

export const packagesRoutes = new Hono()
  .get('/', async (c) => {
    const body: PackagesResponse = { packages: await loadAllPackages(), terms: await loadTerms() }
    return c.json(body)
  })
  .put('/terms', async (c) => {
    const parsed = termsSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(parsed.error)
    return c.json(await saveTerms(parsed.data))
  })
  .put('/:id', async (c) => {
    const parsed = packageSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(parsed.error)
    try {
      return c.json(await savePackage(c.req.param('id'), parsed.data))
    } catch (error) {
      if (error instanceof PackageError) return c.json({ message: error.message }, 400)
      throw error
    }
  })
