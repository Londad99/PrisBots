/**
 * Limpieza de los enlaces que guardan los operadores. Casos reales del CRM:
 * - Instagram copiado desde la pantalla de login: instagram.com/accounts/login/?next=https%3A%2F%2Fwww.instagram.com%2Fnegocio%2F
 * - En "Web", enlaces que no son una web: Instagram, wa.me, Google Drive.
 * - En "Facebook", la página de desarrolladores de Facebook en vez de la del negocio.
 */

/** Rutas de Instagram que no son un perfil, y las cuentas de Meta que a veces quedan pegadas por error. */
const RESERVED_INSTAGRAM_PATHS = new Set([
  'accounts', 'p', 'reel', 'reels', 'explore', 'stories', 'tv', 'direct', 'about', 'legal', 'developer',
  'whatsapp', 'instagram', 'facebook', 'meta', 'threads',
])
const HANDLE = /^[a-z0-9._]{1,30}$/i

function parseUrl(raw: string): URL | null {
  const value = raw.trim()
  if (!value) return null
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
  } catch {
    return null
  }
}

function hostOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/^(www|m)\./, '')
}

/** Usuario de Instagram a partir de una URL (incluidas las de login con ?next=) o de "@usuario". */
export function instagramHandle(raw: string | null): string | null {
  const value = raw?.trim()
  if (!value) return null
  if (/^@?[a-z0-9._]{1,30}$/i.test(value) && !value.includes('.com')) return value.replace(/^@/, '').toLowerCase()
  const url = parseUrl(value)
  if (!url || !hostOf(url).endsWith('instagram.com')) return null
  const [first] = url.pathname.split('/').filter(Boolean)
  if (first === 'accounts') {
    const next = url.searchParams.get('next')
    return next ? instagramHandle(next.startsWith('/') ? `https://www.instagram.com${next}` : next) : null
  }
  if (!first || RESERVED_INSTAGRAM_PATHS.has(first.toLowerCase()) || !HANDLE.test(first)) return null
  return first.toLowerCase()
}

export function instagramUrl(handle: string): string {
  return `https://www.instagram.com/${handle}/`
}

const NOT_A_WEBSITE = ['instagram.com', 'facebook.com', 'fb.com', 'tiktok.com', 'wa.me', 'whatsapp.com', 'drive.google.com', 'docs.google.com']

/** Una "web" que en realidad es una red social, un chat o un archivo compartido. */
export function isRealWebsite(raw: string | null): boolean {
  const url = raw ? parseUrl(raw) : null
  if (!url) return false
  const host = hostOf(url)
  return !NOT_A_WEBSITE.some((domain) => host === domain || host.endsWith(`.${domain}`))
}

/** La página de desarrolladores de Facebook no es la del negocio. */
export function cleanFacebook(raw: string | null): string | null {
  const url = raw ? parseUrl(raw) : null
  if (!url || !hostOf(url).endsWith('facebook.com') || hostOf(url) === 'developers.facebook.com') return null
  return raw?.trim() ?? null
}
