import { resolve4, resolveTxt } from 'node:dns/promises'

/**
 * Registros DNS que deciden si los correos llegan a la bandeja o a spam:
 * SPF (quién puede enviar), DKIM (firma) y DMARC (qué hacer si falla). Además, como en Harvey,
 * si el dominio está en una lista negra (Spamhaus DBL, SURBL) y cuántos días tiene (RDAP):
 * un dominio de menos de 30 días que envía en frío parece spam.
 * Solo lectura: no cambia nada del dominio.
 */

export type DnsState = 'ok' | 'warning' | 'missing'

export interface DnsCheck {
  record: 'SPF' | 'DKIM' | 'DMARC' | 'LISTAS_NEGRAS' | 'ANTIGUEDAD'
  state: DnsState
  detail: string
}

/** Selectores DKIM que crea Hostinger para su correo. */
const HOSTINGER_DKIM_SELECTORS = ['hostingermail-a', 'hostingermail-b', 'hostingermail-c']
const TIMEOUT_MS = 8_000
/** Menos días que esto: el dominio todavía es nuevo para enviar en frío. */
export const MIN_DOMAIN_AGE_DAYS = 30
const BLOCKLISTS = [
  { name: 'Spamhaus DBL', zone: 'dbl.spamhaus.org' },
  { name: 'SURBL', zone: 'multi.surbl.org' },
]

function withTimeout<T>(work: Promise<T>, fallback: T): Promise<T> {
  const timeout = new Promise<T>((resolve) => setTimeout(() => resolve(fallback), TIMEOUT_MS))
  return Promise.race([work, timeout])
}

async function txt(name: string): Promise<string[]> {
  try {
    const records = await withTimeout(resolveTxt(name), [])
    return records.map((chunks) => chunks.join(''))
  } catch {
    return []
  }
}

/** Lo que responde la lista: [] = no aparece; null = no se pudo preguntar. */
async function lookupList(domain: string, zone: string): Promise<string[] | null> {
  try {
    return await withTimeout<string[] | null>(resolve4(`${domain}.${zone}`), null)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    return code === 'ENOTFOUND' || code === 'ENODATA' ? [] : null
  }
}

/** Funciones puras para evaluar lo que devuelve el DNS (se prueban sin red). */
export function evaluateSpf(records: string[]): DnsCheck {
  const spf = records.filter((record) => record.toLowerCase().startsWith('v=spf1'))
  if (spf.length === 0) return { record: 'SPF', state: 'missing', detail: 'No hay registro SPF.' }
  if (spf.length > 1) return { record: 'SPF', state: 'warning', detail: 'Hay más de un registro SPF: deben unirse en uno solo.' }
  const value = spf[0] ?? ''
  if (!/include:_spf\.mail\.hostinger\.com/i.test(value)) {
    return { record: 'SPF', state: 'warning', detail: `El SPF no incluye a Hostinger: ${value}` }
  }
  return { record: 'SPF', state: 'ok', detail: value }
}

export function evaluateDmarc(records: string[]): DnsCheck {
  const dmarc = records.find((record) => record.toLowerCase().startsWith('v=dmarc1'))
  if (!dmarc) return { record: 'DMARC', state: 'missing', detail: 'No hay registro DMARC.' }
  return { record: 'DMARC', state: 'ok', detail: dmarc }
}

export function evaluateDkim(found: string[]): DnsCheck {
  if (found.length === 0) return { record: 'DKIM', state: 'missing', detail: 'No se encontraron los registros DKIM de Hostinger.' }
  return { record: 'DKIM', state: 'ok', detail: `Selectores encontrados: ${found.join(', ')}` }
}

export interface BlocklistAnswer {
  name: string
  /** [] = no aparece; null = no se pudo preguntar. */
  addresses: string[] | null
}

/**
 * 127.0.1.x (Spamhaus) o 127.0.0.x salvo .1 (SURBL) = listado. Spamhaus responde 127.255.255.x
 * cuando la consulta llega por un DNS público (Google, Cloudflare): eso no es estar listado.
 */
export function evaluateBlocklists(answers: BlocklistAnswer[]): DnsCheck {
  const listed = answers.filter(({ addresses }) => addresses?.some((address) => /^127\.0\.(0\.([2-9]|\d{2,3})|1\.\d+)$/.test(address)))
  if (listed.length > 0) return { record: 'LISTAS_NEGRAS', state: 'missing', detail: `Aparece en ${listed.map(({ name }) => name).join(' y ')}: no envíes hasta sacarlo.` }
  const unknown = answers.filter(({ addresses }) => addresses === null || addresses.some((address) => address.startsWith('127.255.255.') || address === '127.0.0.1'))
  if (unknown.length > 0) return { record: 'LISTAS_NEGRAS', state: 'warning', detail: `No se pudo consultar ${unknown.map(({ name }) => name).join(' ni ')}.` }
  return { record: 'LISTAS_NEGRAS', state: 'ok', detail: `No aparece en ${answers.map(({ name }) => name).join(' ni ')}.` }
}

export function domainAgeDays(registeredAt: string | null, now = new Date()): number | null {
  return registeredAt ? Math.floor((now.getTime() - new Date(registeredAt).getTime()) / 86_400_000) : null
}

export function evaluateDomainAge(days: number | null): DnsCheck {
  if (days === null) return { record: 'ANTIGUEDAD', state: 'warning', detail: 'No se pudo saber cuándo se registró el dominio.' }
  if (days < MIN_DOMAIN_AGE_DAYS) return { record: 'ANTIGUEDAD', state: 'warning', detail: `Tiene ${days} días: envía poco hasta que pase de ${MIN_DOMAIN_AGE_DAYS}.` }
  return { record: 'ANTIGUEDAD', state: 'ok', detail: `Registrado hace ${days} días.` }
}

/** El servidor RDAP del registro de ese dominio (.com → Verisign), según el directorio de IANA. */
async function rdapServer(domain: string): Promise<string | null> {
  const tld = domain.split('.').pop()?.toLowerCase() ?? ''
  const response = await fetch('https://data.iana.org/rdap/dns.json', { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) return null
  const bootstrap = (await response.json()) as { services?: Array<[string[], string[]]> }
  const base = bootstrap.services?.find(([tlds]) => tlds.includes(tld))?.[1]?.[0]
  return base ? base.replace(/\/?$/, '/') : null
}

/** Fecha de registro del dominio según RDAP (el reemplazo moderno de whois). */
async function registrationDate(domain: string): Promise<string | null> {
  try {
    const server = await rdapServer(domain)
    if (!server) return null
    const response = await fetch(`${server}domain/${encodeURIComponent(domain)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!response.ok) return null
    const body = (await response.json()) as { events?: Array<{ eventAction?: string; eventDate?: string }> }
    return body.events?.find((event) => event.eventAction === 'registration')?.eventDate ?? null
  } catch {
    return null
  }
}

/**
 * Listo para enviar en frío: no falta SPF, DKIM ni DMARC, no está en una lista negra y no es un
 * dominio nuevo. Lo que no se pudo consultar avisa, pero no frena.
 */
export function domainReady(checks: DnsCheck[], ageDays: number | null): boolean {
  return checks.every((check) => check.state !== 'missing') && (ageDays === null || ageDays >= MIN_DOMAIN_AGE_DAYS)
}

export interface DomainReport {
  checks: DnsCheck[]
  ready: boolean
}

export async function checkDomainDns(domain: string): Promise<DomainReport> {
  const [lists, registered] = await Promise.all([
    Promise.all(BLOCKLISTS.map(async ({ name, zone }) => ({ name, addresses: await lookupList(domain, zone) }))),
    registrationDate(domain),
  ])
  const [root, dmarc, ...dkim] = await Promise.all([
    txt(domain),
    txt(`_dmarc.${domain}`),
    ...HOSTINGER_DKIM_SELECTORS.map(async (selector) => {
      const name = `${selector}._domainkey.${domain}`
      // Hostinger publica 3 selectores; solo el activo trae la clave (los otros dicen "p=" vacío, de reserva).
      const found = (await txt(name)).some((record) => /p=[A-Za-z0-9+/]{20,}/.test(record))
      return found ? selector : null
    }),
  ])
  const ageDays = domainAgeDays(registered)
  const checks = [
    evaluateSpf(root as string[]),
    evaluateDkim((dkim as Array<string | null>).filter((selector): selector is string => selector !== null)),
    evaluateDmarc(dmarc as string[]),
    evaluateBlocklists(lists),
    evaluateDomainAge(ageDays),
  ]
  return { checks, ready: domainReady(checks, ageDays) }
}
