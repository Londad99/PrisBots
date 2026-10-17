/**
 * Extracción de correos de páginas y fragmentos de búsqueda.
 * Funciones puras: no hacen peticiones.
 */

export interface FoundEmail {
  email: string
  /** Texto alrededor del correo, para que el verificador sepa de quién es. */
  context: string
}

const EMAIL_IN_TEXT = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi
const CONTEXT_RADIUS = 160

/** Falsos positivos típicos: nombres de archivo (logo@2x.png), plantillas y servicios técnicos. */
const FILE_EXTENSIONS = /\.(png|jpe?g|gif|webp|svg|ico|js|css|map|woff2?|ttf|mp4|pdf)$/i
const IGNORED_DOMAINS = [
  'example.com', 'example.org', 'domain.com', 'dominio.com', 'email.com', 'correo.com', 'yourdomain.com',
  'sentry.io', 'sentry-next.wixpress.com', 'wixpress.com', 'sentry.wixpress.com', 'godaddy.com',
]
const IGNORED_LOCAL_PARTS = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|webmaster|privacy|abuse)$/i

export function isUsableEmail(email: string): boolean {
  const [local = '', domain = ''] = email.toLowerCase().split('@')
  if (!local || !domain || FILE_EXTENSIONS.test(email)) return false
  if (IGNORED_LOCAL_PARTS.test(local)) return false
  return !IGNORED_DOMAINS.some((ignored) => domain === ignored || domain.endsWith(`.${ignored}`))
}

/** Cloudflare oculta los correos en data-cfemail: el primer byte es la clave XOR del resto. */
export function decodeCloudflareEmail(encoded: string): string | null {
  if (!/^([0-9a-f]{2})+$/i.test(encoded) || encoded.length < 4) return null
  const key = Number.parseInt(encoded.slice(0, 2), 16)
  let decoded = ''
  for (let index = 2; index < encoded.length; index += 2) {
    decoded += String.fromCharCode(Number.parseInt(encoded.slice(index, index + 2), 16) ^ key)
  }
  return decoded
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim()
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
}

/** Correos escritos como "ventas [arroba] negocio [punto] com". */
function deobfuscate(text: string): string {
  return text
    .replace(/\s*[[(]\s*(arroba|at)\s*[\])]\s*/gi, '@')
    .replace(/\s*[[(]\s*(punto|dot)\s*[\])]\s*/gi, '.')
}

export function extractEmailsFromText(text: string): FoundEmail[] {
  const clean = deobfuscate(text)
  const found = new Map<string, FoundEmail>()
  for (const match of clean.matchAll(EMAIL_IN_TEXT)) {
    const email = match[0].toLowerCase().replace(/\.+$/, '')
    if (found.has(email) || !isUsableEmail(email)) continue
    const start = Math.max(0, match.index - CONTEXT_RADIUS)
    const context = clean.slice(start, match.index + match[0].length + CONTEXT_RADIUS).trim()
    found.set(email, { email, context })
  }
  return [...found.values()]
}

export function extractEmailsFromHtml(html: string): FoundEmail[] {
  const text = htmlToText(html)
  const found = new Map(extractEmailsFromText(text).map((item) => [item.email, item]))
  const addHidden = (raw: string) => {
    const email = raw.trim().toLowerCase()
    if (!email.includes('@') || found.has(email) || !isUsableEmail(email)) return
    found.set(email, { email, context: `Enlace de correo en la página: ${email}` })
  }
  for (const match of html.matchAll(/mailto:([^"'?>\s]+)/gi)) addHidden(safeDecode(match[1] ?? ''))
  for (const match of html.matchAll(/data-cfemail="([0-9a-f]+)"/gi)) {
    const decoded = decodeCloudflareEmail(match[1] ?? '')
    if (decoded) addHidden(decoded)
  }
  return [...found.values()]
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const CONTACT_PATH = /contact|contacto|contactenos|contactanos|cont%c3%a1ctanos|nosotros|about|quienes|ubicacion|sedes/i
const MAX_CONTACT_LINKS = 3

/** Enlaces del mismo sitio que suelen tener los datos de contacto. */
export function findContactLinks(html: string, pageUrl: string): string[] {
  const base = new URL(pageUrl)
  const links = new Set<string>()
  for (const match of html.matchAll(/<a\s[^>]*href=["']([^"']+)["']/gi)) {
    const href = match[1] ?? ''
    if (!CONTACT_PATH.test(href)) continue
    let url: URL
    try {
      url = new URL(href, base)
    } catch {
      continue
    }
    if (url.hostname !== base.hostname || !url.protocol.startsWith('http')) continue
    url.hash = ''
    if (url.href !== base.href) links.add(url.href)
    if (links.size >= MAX_CONTACT_LINKS) break
  }
  return [...links]
}
