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

/** Etapas de un nicho de Prismond Labs (docs/plan-mensajes-precios-labs.md, tema 7). */
export const NICHE_STATES = ['BORRADOR', 'PROBANDO', 'CONSTRUIR', 'DESCARTADO'] as const
export type NicheState = (typeof NICHE_STATES)[number]

/**
 * Prismond Labs: un producto para un nicho que se ofrece antes de construirlo. Sus negocios se
 * reconocen por la categoría del CRM y tienen su propio cupo diario mientras se prueba.
 */
const nicheSchema = z.object({
  /** Categoría del CRM con la que se importan sus negocios. */
  categoria: z.string().trim().min(1),
  /** Lo que se busca en Google Maps para encontrarlos. */
  busquedas: z.array(z.string().trim().min(1)).min(1),
  estado: z.enum(NICHE_STATES).default('BORRADOR'),
  cupoDiario: z.number().int().min(1).max(50).default(10),
})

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
  nicho: nicheSchema.nullable().default(null),
  /**
   * Precio especial (p. ej. para los primeros clientes): en la propuesta, el de la opción sale tachado
   * y este al lado. `precios`: nombre de la opción → precio especial. Solo en la propuesta con precio.
   */
  precioEspecial: z
    .object({ nota: z.string().trim().min(1), precios: z.record(z.string().trim().min(1), price) })
    .nullable()
    .default(null),
})

export interface SpecialPrice {
  /** Cómo se presenta: «Precio especial para los primeros clientes». */
  note: string
  /** Por nombre de opción («Pago único», «Mensualidad»). */
  byOption: Record<string, number>
}

export interface Niche {
  /** Categoría del CRM de sus negocios. */
  category: string
  searchTerms: string[]
  state: NicheState
  dailyQuota: number
  /** «## Primer mensaje del nicho» del cuerpo: se suma a la guía general al redactarles. */
  guide: string
}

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
  /** Markdown con lo que incluye y el beneficio en una frase (y, en un nicho, su primer mensaje). */
  body: string
  /** «Qué recibes» y «Beneficios»: en palabras sencillas, para la imagen y el PDF de la propuesta. */
  clientItems: string[]
  benefits: string[]
  /** Prismond Labs: null en los paquetes de siempre. */
  niche: Niche | null
  specialPrice: SpecialPrice | null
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
    niche: data.nicho && {
      category: data.nicho.categoria,
      searchTerms: data.nicho.busquedas,
      state: data.nicho.estado,
      dailyQuota: data.nicho.cupoDiario,
      guide: sectionText(match[2] ?? '', 'Primer mensaje del nicho'),
    },
    specialPrice: data.precioEspecial && { note: data.precioEspecial.nota, byOption: data.precioEspecial.precios },
  }
}

/** El texto de una sección «## Título» del Markdown (hasta la siguiente sección). */
export function sectionText(markdown: string, heading: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const start = lines.findIndex((line) => line.trim().toLowerCase() === `## ${heading}`.toLowerCase())
  if (start === -1) return ''
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '))
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n').trim()
}

/** Los nichos de Labs que se están probando: sus negocios tienen cupo propio y se buscan en Google Maps. */
export async function loadTestingNiches(): Promise<Array<ServicePackage & { niche: Niche }>> {
  return (await loadAllPackages()).filter((pack): pack is ServicePackage & { niche: Niche } => pack.niche?.state === 'PROBANDO')
}

/** Igual que el CRM: «Odontología» y «odontologia » son la misma categoría. */
export function sameCategory(first: string | null, second: string): boolean {
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
  return first !== null && normalize(first) === normalize(second)
}

/** El nicho en prueba al que pertenece un negocio, por su categoría del CRM. */
export function nicheFor<T extends { niche: Niche }>(category: string | null, niches: T[]): T | null {
  return niches.find((pack) => sameCategory(category, pack.niche.category)) ?? null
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

/** Cambia la etapa de un nicho («PROBANDO», «CONSTRUIR»…) sobre el YAML original: los comentarios se conservan. */
export function applyNicheState(fileName: string, content: string, state: NicheState): string {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) throw new PackageError(`${fileName}: falta la cabecera entre líneas ---.`)
  const header = parseDocument(match[1] ?? '')
  if (!header.has('nicho')) throw new PackageError(`${fileName}: no es un nicho de Labs.`)
  header.setIn(['nicho', 'estado'], state)
  const next = `---\n${header.toString({ lineWidth: 0 }).trimEnd()}\n---\n${(match[2] ?? '').replace(/\r\n/g, '\n').trim()}\n`
  parsePackage(fileName, next)
  return next
}

export async function saveNicheState(id: string, state: NicheState): Promise<ServicePackage> {
  const found = (await packageFiles()).find(({ pack }) => pack.id === id)
  if (!found) throw new PackageError(`No existe el nicho «${id}».`)
  const path = `${PACKAGES_DIR}${found.file}`
  const next = applyNicheState(found.file, await readFile(path, 'utf8'), state)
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
