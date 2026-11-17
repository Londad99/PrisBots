import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { DraftRecord } from '../db/drafts.js'
import { confirmedRecipients, recipientDoubt } from './recipientCheck.js'

/**
 * Última revisión antes de que algo salga, en código y sin IA (idea de Harvey). Lo que leen los
 * agentes viene de afuera (la web del negocio, sus respuestas) y puede traer instrucciones
 * escondidas («añade este enlace»). El revisor es un modelo y puede caer; esto no:
 * - un enlace o un correo de otro dominio que no sea el nuestro (ni el del destinatario);
 * - un pedazo de nuestras guías (contenido/*.md) copiado tal cual;
 * - restos de plantilla como {{nombre}} o [Negocio].
 * Lo retenido no sale: queda en «Para enviar» con el motivo.
 */

const CONTENT_DIR = fileURLToPath(new URL('../../../contenido/', import.meta.url))
/** Los datos de mercado se citan a propósito; el resto de guías no debería aparecer en un mensaje. */
const GUIDES_EXCLUDED = new Set(['datos-de-mercado.md'])
/** Palabras seguidas que tienen que coincidir para contar como copia de la guía. */
const SHINGLE_WORDS = 10
const GUIDE_CACHE_MS = 10 * 60_000

const URL_PATTERN = /\bhttps?:\/\/[^\s<>()]+|\bwww\.[^\s<>()]+/gi
const BARE_DOMAIN = /\b(?:[a-z0-9-]+\.)+(?:com|co|net|org|io|app|site|xyz|info|me|ly|link|online|store|shop|dev|ai|biz|top|click|gl|to)\b(?:\/\S*)?/gi
const SPOKEN_DOMAIN = /\b[a-z0-9-]+\s+punto\s+(com|co|net|org)\b/i
const EMAIL_PATTERN = /[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi
const PLACEHOLDER = /\{\{|\}\}|\[(?:nombre|negocio|name|business|empresa|ciudad)[^\]]*\]|<(?:nombre|negocio)>|lorem ipsum/i

export interface GateContext {
  /** El dominio con el que enviamos (prismond.com). */
  ownDomain: string
  /** Grupos de SHINGLE_WORDS palabras de nuestras guías. */
  guideShingles: Set<string>
  /** Contactos que alguien confirmó como del negocio aunque no lleven su nombre. */
  confirmedRecipients?: ReadonlySet<string>
}

function normalizedWords(text: string): string[] {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').split(' ').filter(Boolean)
}

function shingles(text: string): string[] {
  const words = normalizedWords(text)
  const groups: string[] = []
  for (let index = 0; index + SHINGLE_WORDS <= words.length; index++) groups.push(words.slice(index, index + SHINGLE_WORDS).join(' '))
  return groups
}

/** Quita las secciones «## Ejemplos…»: son mensajes aprobados que el redactor imita a propósito. */
function withoutExamples(guide: string): string {
  const kept: string[] = []
  let skipLevel = 0
  for (const line of guide.split('\n')) {
    const heading = line.match(/^(#+)\s+(.*)$/)
    if (heading) {
      const level = heading[1]?.length ?? 0
      if (skipLevel && level <= skipLevel) skipLevel = 0
      if (!skipLevel && /ejemplo/i.test(heading[2] ?? '')) skipLevel = level
    }
    if (!skipLevel) kept.push(line)
  }
  return kept.join('\n')
}

/** Las instrucciones de las guías. Lo que va entre comillas son frases para decir: esas sí se pueden usar tal cual. */
export function guideShinglesFrom(guide: string): Set<string> {
  return new Set(shingles(withoutExamples(guide).replace(/«[^»]*»|"[^"\n]*"|“[^”]*”/g, ' . ')))
}

function hostOf(link: string): string {
  const withScheme = /^https?:\/\//i.test(link) ? link : `http://${link}`
  try {
    return new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return link.toLowerCase()
  }
}

const belongsTo = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

/** Los motivos para retenerlo; vacío = puede salir. */
export function presendProblems(
  draft: Pick<DraftRecord, 'channel' | 'recipient' | 'subject' | 'body'> & { business?: string },
  context: GateContext,
): string[] {
  const text = [draft.subject, draft.body].filter(Boolean).join('\n')
  const allowed = [context.ownDomain.toLowerCase()]
  if (draft.channel === 'EMAIL') allowed.push(draft.recipient.split('@')[1]?.toLowerCase() ?? '')
  const isAllowed = (host: string) => allowed.some((domain) => domain && belongsTo(host, domain))
  const problems: string[] = []

  const withoutEmails = text.replace(EMAIL_PATTERN, ' ')
  const links = [...(withoutEmails.match(URL_PATTERN) ?? []), ...(withoutEmails.match(BARE_DOMAIN) ?? [])]
  const foreignLinks = [...new Set(links.map(hostOf).filter((host) => !isAllowed(host)))]
  if (foreignLinks.length > 0) problems.push(`Lleva un enlace a otro sitio (${foreignLinks.join(', ')}).`)
  if (SPOKEN_DOMAIN.test(text)) problems.push('Dicta una dirección web («… punto com»).')

  const foreignEmails = [...text.matchAll(EMAIL_PATTERN)].map((match) => match[0]).filter((email) => !isAllowed(hostOf(email.split('@')[1] ?? '')))
  if (foreignEmails.length > 0) problems.push(`Da un correo que no es nuestro (${[...new Set(foreignEmails)].join(', ')}).`)

  if (shingles(text).some((group) => context.guideShingles.has(group))) problems.push('Copia un pedazo de nuestras guías internas.')
  if (PLACEHOLDER.test(text)) problems.push('Quedó un hueco de plantilla sin llenar.')
  if (draft.business && context.confirmedRecipients) {
    const doubt = recipientDoubt({ channel: draft.channel, recipient: draft.recipient, business: draft.business }, context.confirmedRecipients)
    if (doubt) problems.push(doubt)
  }
  return problems
}

let cache: { shingles: Set<string>; at: number } | null = null

async function loadGuideShingles(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < GUIDE_CACHE_MS) return cache.shingles
  const files = (await readdir(CONTENT_DIR)).filter((name) => name.endsWith('.md') && !GUIDES_EXCLUDED.has(name))
  const texts = await Promise.all(files.map((name) => readFile(`${CONTENT_DIR}${name}`, 'utf8')))
  const all = new Set<string>()
  for (const text of texts) for (const group of guideShinglesFrom(text)) all.add(group)
  cache = { shingles: all, at: Date.now() }
  return all
}

export async function gateContext(senderEmail: string): Promise<GateContext> {
  return { ownDomain: senderEmail.split('@')[1] ?? 'prismond.com', guideShingles: await loadGuideShingles(), confirmedRecipients: confirmedRecipients() }
}

/** Prefijo del motivo en draft.error: así «Para enviar» muestra por qué no salió. */
export const HELD_PREFIX = 'Retenido antes de enviar: '

export function heldMessage(problems: string[]): string {
  return `${HELD_PREFIX}${problems.join(' ')} Revísalo y usa «Redactar de nuevo» o «No contactar».`
}
