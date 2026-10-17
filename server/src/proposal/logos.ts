import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { fetchImage, fetchPage, normalizeWebsite, type FetchedImage } from '../emailFinder/pageFetcher.js'
import { DATA_DIR } from '../settings/settingsStore.js'

/**
 * Logos de los negocios para la propuesta: data/logos/lead-<id>.(png|jpg), fuera de git.
 * Se buscan en su web (icono o imagen de portada) o los sube el usuario.
 */

const LOGOS_DIR = `${DATA_DIR}logos/`
const EXTENSION: Record<FetchedImage['contentType'], string> = { 'image/png': 'png', 'image/jpeg': 'jpg' }
const MAX_UPLOAD_BYTES = 2_000_000

export interface StoredLogo {
  contentType: FetchedImage['contentType']
  data: Buffer
}

function pathFor(leadId: number, contentType: FetchedImage['contentType']): string {
  return `${LOGOS_DIR}lead-${leadId}.${EXTENSION[contentType]}`
}

export async function getLogo(leadId: number): Promise<StoredLogo | null> {
  for (const contentType of Object.keys(EXTENSION) as Array<FetchedImage['contentType']>) {
    try {
      return { contentType, data: await readFile(pathFor(leadId, contentType)) }
    } catch {
      // No existe con esta extensión: se prueba la siguiente.
    }
  }
  return null
}

export async function saveLogo(leadId: number, logo: StoredLogo): Promise<void> {
  await removeLogo(leadId)
  await mkdir(LOGOS_DIR, { recursive: true })
  await writeFile(pathFor(leadId, logo.contentType), logo.data)
}

export async function removeLogo(leadId: number): Promise<void> {
  await Promise.all(
    (Object.keys(EXTENSION) as Array<FetchedImage['contentType']>).map((type) => rm(pathFor(leadId, type), { force: true })),
  )
}

/** Logo subido desde la interfaz como data URL (PNG o JPG, máximo 2 MB). */
export function parseDataUrl(dataUrl: string): StoredLogo | null {
  const match = dataUrl.match(/^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/=]+)$/)
  if (!match) return null
  const data = Buffer.from(match[2] ?? '', 'base64')
  if (data.byteLength === 0 || data.byteLength > MAX_UPLOAD_BYTES) return null
  return { contentType: match[1] as FetchedImage['contentType'], data }
}

/** Candidatos a logo en el HTML de su web, del mejor al peor: icono grande, icono, imagen de portada. */
export function logoCandidates(html: string, pageUrl: string): string[] {
  const found: string[] = []
  const add = (href: string | undefined) => {
    if (!href) return
    try {
      found.push(new URL(href, pageUrl).href)
    } catch {
      // URL inválida en el HTML del negocio: se ignora.
    }
  }
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0])
  const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}=["']([^"']+)["']`, 'i'))?.[1]
  for (const tag of links.filter((tag) => /rel=["'][^"']*apple-touch-icon/i.test(tag))) add(attr(tag, 'href'))
  for (const tag of links.filter((tag) => /rel=["'][^"']*\bicon\b/i.test(tag) && /\.png|sizes=["'](9[6-9]|[1-9]\d{2,})/i.test(tag))) add(attr(tag, 'href'))
  const ogImage = html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i)?.[0]
  if (ogImage) add(attr(ogImage, 'content'))
  return [...new Set(found)]
}

/** Busca el logo en la web del negocio. Devuelve false si no tiene web o no se encontró ninguno. */
export async function fetchLogoFromWebsite(leadId: number, website: string | null): Promise<boolean> {
  const url = normalizeWebsite(website)
  if (!url) return false
  const page = await fetchPage(url)
  if (!page) return false
  for (const candidate of logoCandidates(page.html, page.url)) {
    const image = await fetchImage(candidate)
    if (image) {
      await saveLogo(leadId, image)
      return true
    }
  }
  return false
}
