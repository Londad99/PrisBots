import { getSettings } from '../settings/settingsStore.js'

const BRAVE_SEARCH_URL = 'https://api.search.brave.com/res/v1/web/search'
const TIMEOUT_MS = 15_000
/** El plan gratuito admite 1 consulta por segundo. */
const MIN_INTERVAL_MS = 1_100

export interface SearchResult {
  url: string
  title: string
  /** Descripción y fragmentos extra que devuelve Brave. */
  snippets: string[]
}

export class BraveSearchError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'BraveSearchError'
    this.status = status
  }
}

interface BraveResponse {
  web?: { results?: Array<{ url: string; title: string; description?: string; extra_snippets?: string[] }> }
}

let lastCallAt = 0

export async function braveSearch(query: string, count = 10): Promise<SearchResult[]> {
  const { braveApiKey } = await getSettings()
  if (!braveApiKey) throw new BraveSearchError('Falta la API key de Brave Search. Configúrala en Ajustes.', 0)

  const wait = lastCallAt + MIN_INTERVAL_MS - Date.now()
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
  lastCallAt = Date.now()

  // Brave no admite Colombia como país (devuelve 422): la ciudad en la consulta ya orienta los resultados.
  const params = new URLSearchParams({ q: query, count: String(count), country: 'ALL', search_lang: 'es', extra_snippets: 'true' })
  let response: Response
  try {
    response = await fetch(`${BRAVE_SEARCH_URL}?${params}`, {
      headers: { Accept: 'application/json', 'X-Subscription-Token': braveApiKey },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    throw new BraveSearchError('No se pudo conectar con Brave Search.', 0)
  }
  if (response.status === 401 || response.status === 403) {
    throw new BraveSearchError('Brave Search rechaza la API key.', response.status)
  }
  if (response.status === 429) {
    throw new BraveSearchError('Se agotó el cupo de Brave Search (por segundo o del mes).', 429)
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { detail?: string } } | null
    const detail = body?.error?.detail ? `: ${body.error.detail}` : ''
    throw new BraveSearchError(`Brave Search respondió ${response.status}${detail}.`, response.status)
  }

  const body = (await response.json()) as BraveResponse
  return (body.web?.results ?? []).map((result) => ({
    url: result.url,
    title: result.title,
    snippets: [result.description ?? '', ...(result.extra_snippets ?? [])].filter(Boolean),
  }))
}
