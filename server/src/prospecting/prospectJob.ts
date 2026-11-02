import { importedToday, logProspectSearch } from '../db/prospectLog.js'
import { BackgroundJob, type JobProgress } from '../jobs/backgroundJob.js'
import { loadTestingNiches } from '../packages/packages.js'
import { getSettings, type ProspectTerm, type Settings } from '../settings/settingsStore.js'
import {
  botBacklog, botUserId, categoryIds, categoryKey, importPlaces, placesUsage, searchHistory, searchPlaces,
} from './crmPlaces.js'
import { allowanceFor, pickPlaces, planSearches, type Allowance, type PlannedSearch } from './rules.js'

/**
 * Agentes 1 y 2 del bot prospector (fase 7a): el planificador elige qué buscar y el buscador
 * busca en Google Maps (Prospectar del CRM) e importa los negocios nuevos a nombre del bot.
 * Sin IA: investigar y clasificar es la fase 7b.
 */
export const prospectJob = new BackgroundJob()

/** Google devuelve como mucho 3 páginas (60 negocios) por búsqueda. */
const MAX_PAGES = 3

export interface ProspectPreview {
  allowance: Allowance
  backlog: number
  importedToday: number
  placesUsed: number
  placesLimit: number
  /** Las próximas búsquedas, para que se vea qué va a hacer. */
  next: PlannedSearch[]
  pendingSearches: number
}

/** Los nichos de Labs en prueba se buscan primero, con su categoría del CRM: sin negocios no hay prueba. */
async function withNicheTerms(terms: ProspectTerm[]): Promise<ProspectTerm[]> {
  const niches = await loadTestingNiches()
  return [...niches.flatMap((pack) => pack.niche.searchTerms.map((term) => ({ term, category: pack.niche.category }))), ...terms]
}

/** Cupo, reserva y plan de hoy, leídos del CRM. No busca nada. */
async function assess(settings: Settings) {
  const [usage, history, ownerId] = await Promise.all([placesUsage(), searchHistory(), botUserId()])
  const backlog = await botBacklog(ownerId)
  const today = importedToday()
  const plan = planSearches({ terms: await withNicheTerms(settings.prospectTerms), zones: settings.prospectZones, city: settings.prospectCity, region: settings.prospectRegion, history, now: new Date() })
  return { usage, ownerId, backlog, today, plan, allowance: allowanceFor(allowanceInput(settings, today, backlog, usage)) }
}

/** Lo que haría una tanda ahora mismo, sin buscar nada. */
export async function previewProspecting(): Promise<ProspectPreview> {
  const { usage, backlog, today, plan, allowance } = await assess(await getSettings())
  return {
    allowance,
    backlog,
    importedToday: today,
    placesUsed: usage.used,
    placesLimit: usage.limit,
    next: plan.slice(0, 8),
    pendingSearches: plan.length,
  }
}

export function startProspecting(): boolean {
  return prospectJob.start(async (progress) => {
    const settings = await getSettings()
    const { allowance, plan, ownerId } = await assess(settings)
    if (allowance.reason) {
      progress.fail(allowance.reason)
      return
    }
    const categories = await categoryIds()
    if (plan.length === 0) {
      progress.fail('Ya se buscaron todas las combinaciones de tipo de negocio y zona en los últimos 30 días. Agrega zonas o tipos de negocio en Prospección → Qué buscar.')
      return
    }
    const budget = { searches: allowance.searches, imports: allowance.imports }
    progress.setTotal(budget.imports)
    for (const search of plan) {
      if (budget.searches <= 0 || budget.imports <= 0) break
      const categoryId = categories.get(categoryKey(search.category))
      if (!categoryId) {
        progress.fail(`La categoría «${search.category}» no existe en el CRM (o está inactiva). Corrígela en Prospección → Qué buscar.`)
        return
      }
      await runSearch(search, { categoryId, ownerId, city: settings.prospectCity }, budget, progress)
    }
  })
}

interface ImportTarget {
  categoryId: number
  ownerId: number
  city: string
}

/** Una búsqueda, página por página mientras haya cupo y Google tenga más. */
async function runSearch(search: PlannedSearch, target: ImportTarget, budget: { searches: number; imports: number }, progress: JobProgress): Promise<void> {
  let pageToken: string | null = null
  for (let page = 0; page < MAX_PAGES && budget.searches > 0 && budget.imports > 0; page++) {
    progress.setCurrent(`${search.term} en ${search.area}${page > 0 ? ` (página ${page + 1})` : ''}`)
    let imported = 0
    const skipped: Record<string, number> = {}
    try {
      const result = await searchPlaces(search.term, search.area, page, pageToken)
      if (!result.fromCache) budget.searches--
      const { toImport, skipped: skippedPlaces } = pickPlaces(result.results, budget.imports)
      for (const { reason } of skippedPlaces) skipped[reason] = (skipped[reason] ?? 0) + 1
      if (toImport.length > 0) {
        const response = await importPlaces({ term: search.term, area: search.area, placeIds: toImport.map((place) => place.placeId), ...target })
        imported = response.created.length
        for (const created of response.created) {
          progress.setCurrent(`Importado: ${created.businessName}`)
          progress.step(true)
        }
        if (response.skipped.length > 0) skipped.RECHAZADO_POR_CRM = response.skipped.length
      }
      budget.imports -= imported
      logProspectSearch({ term: search.term, area: search.area, page, fromCache: result.fromCache, results: result.results.length, imported, skipped, error: null })
      pageToken = result.nextPageToken
      if (!pageToken) return
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error inesperado'
      logProspectSearch({ term: search.term, area: search.area, page, fromCache: false, results: 0, imported, skipped, error: message })
      // Un error de Google en una zona no detiene la tanda: se pasa a la siguiente búsqueda.
      return
    }
  }
}

function allowanceInput(settings: Settings, today: number, backlog: number, usage: { used: number; limit: number; enabled: boolean }) {
  return {
    dailyImports: settings.prospectDailyImports,
    importedToday: today,
    backlogTarget: settings.prospectBacklogTarget,
    backlog,
    searchesPerRun: settings.prospectSearchesPerRun,
    placesUsed: usage.used,
    placesLimit: usage.limit,
    placesEnabled: usage.enabled,
  }
}
