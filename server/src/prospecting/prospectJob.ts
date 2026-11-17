import { importedToday, logProspectSearch } from '../db/prospectLog.js'
import { BackgroundJob, type JobProgress } from '../jobs/backgroundJob.js'
import { loadTestingNiches } from '../packages/packages.js'
import { getSettings, type ProspectTerm, type Settings } from '../settings/settingsStore.js'
import {
  botBacklog, botUserId, categoryIds, categoryKey, importPlaces, placesUsage, searchHistory, searchPlaces,
} from './crmPlaces.js'
import { allowanceFor, nicheAllowanceFor, pickPlaces, planSearches, type Allowance, type PlannedSearch } from './rules.js'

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

/**
 * Los nichos de Labs en prueba se buscan primero, con su categoría del CRM y su propio cupo:
 * sin negocios no hay prueba.
 */
async function nicheTerms(): Promise<{ terms: ProspectTerm[]; quota: number }> {
  const niches = await loadTestingNiches()
  return {
    terms: niches.flatMap((pack) => pack.niche.searchTerms.map((term) => ({ term, category: pack.niche.category }))),
    quota: niches.reduce((total, pack) => total + pack.niche.dailyQuota, 0),
  }
}

/** Cupo, reserva y plan de hoy, leídos del CRM. No busca nada. */
async function assess(settings: Settings) {
  const [usage, history, ownerId, niche] = await Promise.all([placesUsage(), searchHistory(), botUserId(), nicheTerms()])
  const backlog = await botBacklog(ownerId)
  const today = importedToday()
  const now = new Date()
  const place = {
    zones: settings.prospectZones, city: settings.prospectCity, region: settings.prospectRegion,
    otherCities: settings.prospectOtherCities, homeShare: settings.prospectHomeShare, history, now,
  }
  const input = allowanceInput(settings, today, backlog, usage)
  const nicheImportedToday = importedToday(now, niche.terms.map(({ term }) => term))
  return {
    usage, ownerId, backlog, today,
    nichePlan: planSearches({ terms: niche.terms, ...place }),
    plan: planSearches({ terms: settings.prospectTerms, ...place }),
    nicheAllowance: niche.terms.length > 0 ? nicheAllowanceFor({ ...input, nicheQuota: niche.quota, nicheImportedToday }) : null,
    allowance: allowanceFor(input),
  }
}

/** Lo que se ve en Prospección: si el nicho puede buscar, la tanda no está frenada. */
function combinedAllowance(niche: Allowance | null, general: Allowance): Allowance {
  if (!niche || niche.reason) return general
  if (general.reason) return niche
  return { imports: niche.imports + general.imports, searches: Math.max(niche.searches, general.searches), reason: null }
}

/** Lo que haría una tanda ahora mismo, sin buscar nada. */
export async function previewProspecting(): Promise<ProspectPreview> {
  const { usage, backlog, today, nichePlan, plan, nicheAllowance, allowance } = await assess(await getSettings())
  const next = [...(nicheAllowance && !nicheAllowance.reason ? nichePlan : []), ...(allowance.reason ? [] : plan)]
  return {
    allowance: combinedAllowance(nicheAllowance, allowance),
    backlog,
    importedToday: today,
    placesUsed: usage.used,
    placesLimit: usage.limit,
    next: (next.length > 0 ? next : [...nichePlan, ...plan]).slice(0, 8),
    pendingSearches: nichePlan.length + plan.length,
  }
}

export function startProspecting(): boolean {
  return prospectJob.start(async (progress) => {
    const settings = await getSettings()
    const first = await assess(settings)
    const allowance = combinedAllowance(first.nicheAllowance, first.allowance)
    if (allowance.reason) {
      progress.fail(allowance.reason)
      return
    }
    if (first.nichePlan.length + first.plan.length === 0) {
      progress.fail('Ya se buscaron todas las combinaciones de tipo de negocio y zona en los últimos 30 días. Agrega zonas o tipos de negocio en Prospección → Qué buscar.')
      return
    }
    const categories = await categoryIds()
    const target = { ownerId: first.ownerId }
    progress.setTotal(allowance.imports)
    // Las búsquedas por tanda se comparten entre el nicho y los demás rubros.
    let searchesLeft = allowance.searches
    if (first.nicheAllowance && !first.nicheAllowance.reason) {
      const left = await runPlan(first.nichePlan, first.nicheAllowance, categories, target, progress)
      if (left === null) return
      searchesLeft = left
    }
    // Lo que importó el nicho ya cuenta para el máximo del día y para la reserva: se vuelve a medir.
    const general = (await assess(settings)).allowance
    if (!general.reason) {
      await runPlan(first.plan, { ...general, searches: Math.min(general.searches, searchesLeft) }, categories, target, progress)
    }
  })
}

/**
 * Corre las búsquedas de un plan mientras dure su cupo. Devuelve las búsquedas que sobraron, o
 * null si falta una categoría en el CRM.
 */
async function runPlan(
  plan: PlannedSearch[],
  allowance: Allowance,
  categories: Map<string, number>,
  target: Omit<ImportTarget, 'categoryId' | 'city'>,
  progress: JobProgress,
): Promise<number | null> {
  const budget = { searches: allowance.searches, imports: allowance.imports }
  for (const search of plan) {
    if (budget.searches <= 0 || budget.imports <= 0) break
    const categoryId = categories.get(categoryKey(search.category))
    if (!categoryId) {
      progress.fail(`La categoría «${search.category}» no existe en el CRM (o está inactiva). Corrígela en Prospección → Qué buscar.`)
      return null
    }
    // Cada negocio se importa con la ciudad de su búsqueda (no siempre la principal).
    await runSearch(search, { ...target, categoryId, city: search.city }, budget, progress)
  }
  return budget.searches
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
