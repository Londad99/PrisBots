import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { z } from 'zod'

/**
 * Paquetes que ofrece Prismond: PrisBots/paquetes/*.md, con cabecera YAML y el detalle en Markdown.
 * Se leen en cada uso, así que editarlos no exige reiniciar nada.
 */

const PACKAGES_DIR = fileURLToPath(new URL('../../../paquetes/', import.meta.url))

const headerSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  nombre: z.string().min(1),
  precioImplementacionCOP: z.number().int().positive().nullable(),
  mensualidadCOP: z.number().int().positive().nullable(),
  /** Oferta de la propuesta con precio (p. ej. pagar meses por adelantado). Nunca va a los prompts. */
  ofertaPropuesta: z.string().trim().min(1).nullable().default(null),
  idealPara: z.array(z.string()).min(1),
  noRecomendadoSi: z.array(z.string()).default([]),
})

export interface ServicePackage {
  id: string
  name: string
  setupPriceCop: number | null
  monthlyPriceCop: number | null
  /** Solo en la propuesta con precio; los agentes no la ven. */
  offer: string | null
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
    setupPriceCop: data.precioImplementacionCOP,
    monthlyPriceCop: data.mensualidadCOP,
    offer: data.ofertaPropuesta,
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

export async function loadPackages(): Promise<ServicePackage[]> {
  const files = (await readdir(PACKAGES_DIR)).filter((file) => file.endsWith('.md')).sort()
  const packages = await Promise.all(
    files.map(async (file) => parsePackage(file, await readFile(`${PACKAGES_DIR}${file}`, 'utf8'))),
  )
  if (packages.length === 0) throw new PackageError('No hay paquetes en la carpeta paquetes/.')
  return packages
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
