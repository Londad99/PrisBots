/**
 * Descarga de páginas públicas para buscar correos.
 * Solo http(s), sin direcciones de la red local, con tiempo y tamaño máximos.
 */

const TIMEOUT_MS = 12_000
const MAX_BYTES = 1_500_000
const USER_AGENT = 'Mozilla/5.0 (compatible; PrisBots/1.0; +https://prismond.com)'

/** Redes donde no se busca: bloquean el acceso automático y sus términos lo prohíben. */
const SOCIAL_HOSTS = ['instagram.com', 'facebook.com', 'fb.com', 'tiktok.com', 'linkedin.com', 'x.com', 'twitter.com', 'youtube.com', 'wa.me', 'whatsapp.com']

export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
}

export function isSocialUrl(url: string): boolean {
  const host = hostOf(url)
  return host !== null && SOCIAL_HOSTS.some((social) => host === social || host.endsWith(`.${social}`))
}

/** Evita que una URL escrita en el CRM haga que PrisBots consulte equipos de la red local. */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host === '::1') return true
  const ipv4 = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/)
  if (!ipv4) return false
  const [first, second] = [Number(ipv4[1]), Number(ipv4[2])]
  return first === 0 || first === 10 || first === 127 || (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168)
}

/** Acepta "negocio.com" sin esquema, como lo escriben a veces los operadores. */
export function normalizeWebsite(raw: string | null): string | null {
  const value = raw?.trim()
  if (!value) return null
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`
  try {
    const url = new URL(withScheme)
    return isPrivateHost(url.hostname) ? null : url.href
  } catch {
    return null
  }
}

export interface FetchedPage {
  url: string
  html: string
}

/** Devuelve null si la página no existe, no es HTML o no responde: buscar correos es "lo mejor posible". */
export async function fetchPage(rawUrl: string): Promise<FetchedPage | null> {
  const url = normalizeWebsite(rawUrl)
  if (!url || isSocialUrl(url)) return null
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'es-CO,es;q=0.9' },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const finalHost = hostOf(response.url)
    if (!response.ok || !finalHost || isPrivateHost(finalHost)) return null
    if (!response.headers.get('content-type')?.includes('html')) return null
    return { url: response.url, html: await readLimited(response) }
  } catch {
    return null
  }
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let html = ''
  let bytes = 0
  while (bytes < MAX_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    html += decoder.decode(value, { stream: true })
  }
  await reader.cancel().catch(() => undefined)
  return html
}

/** Imágenes que aceptan la imagen y el PDF de la propuesta. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg'] as const
const MAX_IMAGE_BYTES = 2_000_000

export interface FetchedImage {
  contentType: (typeof IMAGE_TYPES)[number]
  data: Buffer
}

/** Descarga una imagen pública (logo de un negocio) con las mismas protecciones que las páginas. */
export async function fetchImage(rawUrl: string): Promise<FetchedImage | null> {
  const url = normalizeWebsite(rawUrl)
  if (!url) return null
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'image/png,image/jpeg' },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const finalHost = hostOf(response.url)
    const contentType = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase()
    if (!response.ok || !finalHost || isPrivateHost(finalHost)) return null
    if (!IMAGE_TYPES.includes(contentType as FetchedImage['contentType'])) return null
    const data = Buffer.from(await response.arrayBuffer())
    if (data.byteLength === 0 || data.byteLength > MAX_IMAGE_BYTES) return null
    return { contentType: contentType as FetchedImage['contentType'], data }
  } catch {
    return null
  }
}
