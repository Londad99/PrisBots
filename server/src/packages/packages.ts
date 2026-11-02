import { readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parse, parseDocument } from 'yaml'
import { z } from 'zod'

/**
 * Paquetes que ofrece Prismond: PrisBots/paquetes/*.md, con cabecera YAML y el detalle en Markdown.
 * Se leen en cada uso, así que editarlos (a mano o desde la pestaña «Paquetes») no exige reiniciar nada.
 * Los agentes solo ven los que llevan `prospectar: true`; los demás son para la consulta y la venta.
 */

const PACKAGES_DIR = fileURLToPath(new URL('../../../paquetes/', import.meta.url))

const price = z.number().int().positive()

/** Una forma de pagar el paquete o un nivel del plan (2026-11-01): «Pago único» y «Mensualidad», o «Básico», «Activo» y «Pro». */
const optionSchema = z
  .object({
    nombre: z.string().trim().min(1),
    precioImplementacionCOP: price.nullable().default(null),
    mensualidadCOP: price.nullable().default(null),
    /** Permanencia mínima de la mensualidad. */
    mesesMinimos: z.number().int().positive().nullable().default(null),
    detalle: z.string().trim().min(1),
  })
  .refine((option) => option.precioImplementacionCOP !== null || option.mensualidadCOP !== null, 'cada opción necesita un precio')

const extraSchema = z.object({ nombre: z.string().trim().min(1), precioCOP: price })

const headerSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  nombre: z.string().min(1),
  precioImplementacionCOP: z.number().int().positive().nullable(),
  mensualidadCOP: z.number().int().positive().nullable(),
  /** Oferta de la propuesta con precio (p. ej. pagar meses por adelantado). Nunca va a los prompts. */
  ofertaPropuesta: z.string().trim().min(1).nullable().default(null),
  idealPara: z.array(z.string()).min(1),
  noRecomendadoSi: z.array(z.string()).default([]),
  /** Los agentes lo ofrecen en frío. Solo lo que se nota desde afuera (sin web, pedidos por chat). */
  prospectar: z.boolean().default(true),
  tipo: z.enum(['paquete', 'plan-mensual']).default('paquete'),
  orden: z.number().int().default(99),
  /** Mensualidad en rango (p. ej. soporte de $50.000 a $80.000): el tope. */
  mensualidadHastaCOP: z.number().int().positive().nullable().default(null),
  /** Cómo se cobra cuando no hay precio fijo. Solo para el equipo; nunca va a los prompts. */
  notaPrecio: z.string().trim().min(1).nullable().default(null),
  opciones: z.array(optionSchema).default([]),
  /** Lo que se suma suelto a cualquier opción (p. ej. una publicación adicional). */
  extras: z.array(extraSchema).default([]),
})

export interface PackageOption {
  name: string
  setupPriceCop: number | null
  monthlyPriceCop: number | null
  minMonths: number | null
  detail: string
}

export interface PackageExtra {
  name: string
  priceCop: number
}

export interface ServicePackage {
  id: string
  name: string
  prospect: boolean
  kind: 'paquete' | 'plan-mensual'
  order: number
  setupPriceCop: number | null
  monthlyPriceCop: number | null
  monthlyPriceMaxCop: number | null
  priceNote: string | null
  /** Solo en la propuesta con precio; los agentes no la ven. */
  offer: string | null
  /** Formas de pago o niveles; vacío = solo el precio de arriba. Los agentes no los ven. */
  options: PackageOption[]
  extras: PackageExtra[]
  idealFor: string[]
  notRecommendedIf: string[]
  /** Markdown con lo que incluye y el beneficio en una frase. */
  body: string
  /** «Qué recibes» y «Beneficios»: en palabras sencillas, para la imagen y el PDF de la propuesta. */
  clientItems: string[]
  benefits: string[]
}

export class PackageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PackageError'
  }
}

export function parsePackage(fileName: string, content: string): ServicePackage {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) throw new PackageError(`${fileName}: falta la cabecera entre líneas ---.`)
  const header = headerSchema.safeParse(parse(match[1] ?? ''))
  if (!header.success) {
    const problems = header.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
    throw new PackageError(`${fileName}: cabecera inválida (${problems}).`)
  }
  const data = header.data
  return {
    id: data.id,
    name: data.nombre,
    prospect: data.prospectar,
    kind: data.tipo,
    order: data.orden,
    setupPriceCop: data.precioImplementacionCOP,
    monthlyPriceCop: data.mensualidadCOP,
    monthlyPriceMaxCop: data.mensualidadHastaCOP,
    priceNote: data.notaPrecio,
    offer: data.ofertaPropuesta,
    options: data.opciones.map((option) => ({
      name: option.nombre,
      setupPriceCop: option.precioImplementacionCOP,
      monthlyPriceCop: option.mensualidadCOP,
      minMonths: option.mesesMinimos,
      detail: option.detalle,
    })),
    extras: data.extras.map((extra) => ({ name: extra.nombre, priceCop: extra.precioCOP })),
    idealFor: data.idealPara,
    notRecommendedIf: data.noRecomendadoSi,
    body: (match[2] ?? '').trim(),
    clientItems: bulletsUnder(match[2] ?? '', 'Qué recibes'),
    benefits: bulletsUnder(match[2] ?? '', 'Beneficios'),
  }
}

/** Viñetas de una sección «## Título» del Markdown (hasta la siguiente sección). */
export function bulletsUnder(markdown: string, heading: string): string[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const start = lines.findIndex((line) => line.trim().toLowerCase() === `## ${heading}`.toLowerCase())
  if (start === -1) return []
  const bullets: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break
    const bullet = line.match(/^\s*[-*]\s+(.+)$/)?.[1]?.trim()
    if (bullet) bullets.push(bullet)
  }
  return bullets
}

async function packageFiles(): Promise<Array<{ file: string; pack: ServicePackage }>> {
  const files = (await readdir(PACKAGES_DIR)).filter((file) => file.endsWith('.md')).sort()
  return Promise.all(files.map(async (file) => ({ file, pack: parsePackage(file, await readFile(`${PACKAGES_DIR}${file}`, 'utf8')) })))
}

/** Todos, en el orden de la pestaña «Paquetes». */
export async function loadAllPackages(): Promise<ServicePackage[]> {
  return (await packageFiles()).map(({ pack }) => pack).sort((a, b) => a.order - b.order)
}

/** Los que ofrecen los agentes al prospectar (y con los que puntúan y redactan). */
export async function loadPackages(): Promise<ServicePackage[]> {
  const packages = (await loadAllPackages()).filter((pack) => pack.prospect)
  if (packages.length === 0) throw new PackageError('No hay paquetes para prospectar en la carpeta paquetes/.')
  return packages
}

/** Lo que se puede cambiar desde la pestaña «Paquetes». */
export interface PackageChanges {
  name: string
  setupPriceCop: number | null
  monthlyPriceCop: number | null
  monthlyPriceMaxCop: number | null
  priceNote: string | null
  offer: string | null
  options: PackageOption[]
  extras: PackageExtra[]
  idealFor: string[]
  notRecommendedIf: string[]
  body: string
}

/**
 * Reescribe la cabecera y el detalle de un paquete. La cabecera se edita sobre el YAML original,
 * así que los comentarios se conservan. Antes de guardar se vuelve a leer, por si quedó inválido.
 */
export function applyPackageChanges(fileName: string, content: string, changes: PackageChanges): string {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) throw new PackageError(`${fileName}: falta la cabecera entre líneas ---.`)
  const header = parseDocument(match[1] ?? '')
  const fields: Record<string, unknown> = {
    nombre: changes.name,
    precioImplementacionCOP: changes.setupPriceCop,
    mensualidadCOP: changes.monthlyPriceCop,
    mensualidadHastaCOP: changes.monthlyPriceMaxCop,
    notaPrecio: changes.priceNote,
    ofertaPropuesta: changes.offer,
    opciones: changes.options.map((option) => ({
      nombre: option.name,
      ...(option.setupPriceCop !== null && { precioImplementacionCOP: option.setupPriceCop }),
      ...(option.monthlyPriceCop !== null && { mensualidadCOP: option.monthlyPriceCop }),
      ...(option.minMonths !== null && { mesesMinimos: option.minMonths }),
      detalle: option.detail,
    })),
    extras: changes.extras.map((extra) => ({ nombre: extra.name, precioCOP: extra.priceCop })),
    idealPara: changes.idealFor,
    noRecomendadoSi: changes.notRecommendedIf,
  }
  for (const [key, value] of Object.entries(fields)) {
    // Un campo opcional vacío que no estaba no se agrega como «null» ni como lista vacía.
    if ((value === null || (Array.isArray(value) && value.length === 0)) && !header.has(key)) continue
    header.set(key, value)
  }
  const next = `---\n${header.toString({ lineWidth: 0 }).trimEnd()}\n---\n${changes.body.replace(/\r\n/g, '\n').trim()}\n`
  parsePackage(fileName, next)
  return next
}

export async function savePackage(id: string, changes: PackageChanges): Promise<ServicePackage> {
  const found = (await packageFiles()).find(({ pack }) => pack.id === id)
  if (!found) throw new PackageError(`No existe el paquete «${id}».`)
  const path = `${PACKAGES_DIR}${found.file}`
  const next = applyPackageChanges(found.file, await readFile(path, 'utf8'), changes)
  // Escribir a un temporal y renombrar evita dejar el archivo a medias si algo falla.
  await writeFile(`${path}.tmp`, next, 'utf8')
  await rename(`${path}.tmp`, path)
  return parsePackage(found.file, next)
}

/** Resumen para los prompts: sin precios, que los agentes no deben mencionar en el primer contacto. */
export function packagesForPrompt(packages: ServicePackage[]): string {
  return packages
    .map((pack) =>
      [
        `### ${pack.name} (id: ${pack.id})`,
        `Ideal para: ${pack.idealFor.join('; ')}`,
        pack.notRecommendedIf.length > 0 ? `No recomendado si: ${pack.notRecommendedIf.join('; ')}` : '',
        pack.body,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n')
}
