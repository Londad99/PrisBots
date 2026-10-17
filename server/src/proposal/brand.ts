import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

/** Recursos de marca para la imagen y el PDF: logo de Prismond, colores y la tipografía Inter. */

const require = createRequire(import.meta.url)
const LOGO_PATH = fileURLToPath(new URL('../../../contenido/marca/logo-prismond.png', import.meta.url))

export const COLORS = {
  brand: '#5a47e5',
  brandDark: '#352d81',
  brandSoft: '#f1f0fe',
  ink: '#0f1330',
  text: '#334155',
  muted: '#64748b',
  line: '#e2e8f0',
  white: '#ffffff',
  success: '#059669',
} as const

let logoCache: Buffer | null = null
export async function prismondLogo(): Promise<Buffer> {
  logoCache ??= await readFile(LOGO_PATH)
  return logoCache
}

export interface FontFile {
  weight: 400 | 600 | 700 | 800
  data: Buffer
}

let fontCache: FontFile[] | null = null
/** Inter (latín: incluye tildes y ñ), de @fontsource/inter. */
export async function interFonts(): Promise<FontFile[]> {
  if (fontCache) return fontCache
  const weights = [400, 600, 700, 800] as const
  fontCache = await Promise.all(
    weights.map(async (weight) => ({
      weight,
      data: await readFile(require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff`)),
    })),
  )
  return fontCache
}

export function dataUrl(contentType: string, data: Buffer): string {
  return `data:${contentType};base64,${data.toString('base64')}`
}
