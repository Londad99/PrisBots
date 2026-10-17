import type { Dossier } from '../intake/dossier.js'
import { braveSearch } from '../search/braveSearch.js'
import { extractEmailsFromHtml, extractEmailsFromText, findContactLinks } from './extractEmails.js'
import { fetchPage, hostOf, isSocialUrl, normalizeWebsite } from './pageFetcher.js'
import { domainReceivesMail, verifyCandidates, type Candidate, type Confidence } from './verifyEmail.js'

/** Páginas de resultados que se abren además de leer los fragmentos. */
const RESULT_PAGES_TO_OPEN = 3
const MAX_CANDIDATES = 8

export interface FinderOutcome {
  status: 'FOUND' | 'NOT_FOUND'
  email: string | null
  confidence: Confidence | null
  sourceUrl: string | null
  reason: string
  candidatesSeen: number
  searchesUsed: number
}

/** Agente "Buscador de contacto": web propia → Brave Search → verificador (LLM) → registro MX. */
export async function findContact(dossier: Dossier): Promise<FinderOutcome> {
  const website = normalizeWebsite(dossier.website ?? dossier.research?.websiteUrl ?? null)
  const ownHost = website && !isSocialUrl(website) ? hostOf(website) : null
  const candidates = new Map<string, Candidate>()
  const add = (candidate: Candidate) => {
    if (candidates.size < MAX_CANDIDATES && !candidates.has(candidate.email)) candidates.set(candidate.email, candidate)
  }

  if (website && ownHost) for (const candidate of await scanOwnSite(website)) add(candidate)

  let searchesUsed = 0
  const ownDomainHit = [...candidates.values()].some((candidate) => emailDomain(candidate.email) === ownHost)
  if (!ownDomainHit) {
    const search = await searchWeb(dossier, ownHost)
    searchesUsed = search.searches
    for (const candidate of search.candidates) add(candidate)
  }

  const list = [...candidates.values()]
  const notFound = (reason: string): FinderOutcome => ({
    status: 'NOT_FOUND', email: null, confidence: null, sourceUrl: null, reason, candidatesSeen: list.length, searchesUsed,
  })
  if (list.length === 0) return notFound('No se encontró ningún correo publicado.')

  const verdict = await decide(dossier, website, ownHost, list)
  if (!verdict.email || verdict.confidence === 'BAJA') return notFound(verdict.reason)
  if (!(await domainReceivesMail(verdict.email))) {
    return notFound(`${verdict.email} parecía correcto, pero su dominio no recibe correo (sin registro MX).`)
  }
  const chosen = list.find((candidate) => candidate.email === verdict.email)
  return {
    status: 'FOUND',
    email: verdict.email,
    confidence: verdict.confidence,
    sourceUrl: chosen?.sourceUrl ?? null,
    reason: verdict.reason,
    candidatesSeen: list.length,
    searchesUsed,
  }
}

async function decide(dossier: Dossier, website: string | null, ownHost: string | null, list: Candidate[]) {
  // Un único correo, en su propia web y con su propio dominio: no hace falta gastar el LLM.
  const ownDomain = list.filter((candidate) => candidate.source === 'WEB_PROPIA' && emailDomain(candidate.email) === ownHost)
  if (list.length === 1 && ownDomain.length === 1) {
    return { email: ownDomain[0]?.email ?? null, confidence: 'ALTA' as const, reason: 'Publicado en su propia web y con el dominio de esa web.' }
  }
  return verifyCandidates(
    {
      businessName: dossier.businessName,
      category: dossier.category,
      city: dossier.city,
      website,
      instagramHandle: dossier.socials.instagramHandle,
    },
    list,
  )
}

async function scanOwnSite(website: string): Promise<Candidate[]> {
  const home = await fetchPage(website)
  if (!home) return []
  const pages = [home]
  for (const link of findContactLinks(home.html, home.url)) {
    const page = await fetchPage(link)
    if (page) pages.push(page)
  }
  return pages.flatMap((page) =>
    extractEmailsFromHtml(page.html).map((found) => ({ ...found, sourceUrl: page.url, source: 'WEB_PROPIA' as const })),
  )
}

/**
 * Hasta 3 búsquedas: por nombre y ciudad, y por el usuario de Instagram, que suele
 * repetirse en directorios, Facebook o TikTok junto al correo de la biografía.
 */
export function searchQueries(dossier: Dossier): string[] {
  const place = [dossier.city, 'Colombia'].filter(Boolean).join(' ')
  const handle = dossier.socials.instagramHandle
  return [
    `"${dossier.businessName}" ${place} correo`,
    ...(handle
      ? [`"${handle}"`, `"${handle}" gmail OR hotmail OR outlook OR correo`]
      : [`"${dossier.businessName}" ${place} gmail OR hotmail OR outlook`]),
  ]
}

async function searchWeb(dossier: Dossier, ownHost: string | null): Promise<{ candidates: Candidate[]; searches: number }> {
  const queries = searchQueries(dossier)
  const results = []
  for (const query of queries) results.push(...(await braveSearch(query)))
  const sourceOf = (url: string) => (ownHost && hostOf(url) === ownHost ? ('WEB_PROPIA' as const) : ('BUSQUEDA' as const))

  // Los fragmentos sí se leen también de redes sociales (la biografía suele traer el correo):
  // son datos que da Brave. Lo que nunca se hace es abrir esas páginas.
  const candidates: Candidate[] = results.flatMap((result) =>
    extractEmailsFromText(`${result.title}. ${result.snippets.join(' ')}`).map((found) => ({
      ...found,
      sourceUrl: result.url,
      source: sourceOf(result.url),
    })),
  )
  const openable = [...new Map(results.filter((result) => !isSocialUrl(result.url)).map((result) => [result.url, result])).values()]
  for (const result of openable.slice(0, RESULT_PAGES_TO_OPEN)) {
    const page = await fetchPage(result.url)
    if (!page) continue
    for (const found of extractEmailsFromHtml(page.html)) {
      candidates.push({ ...found, sourceUrl: page.url, source: sourceOf(page.url) })
    }
  }
  return { candidates, searches: queries.length }
}

function emailDomain(email: string): string {
  return (email.split('@')[1] ?? '').replace(/^www\./, '')
}
