import type { ProspectTerm } from '../settings/settingsStore.js'

/**
 * Planificador de la prospección (fase 7a): qué buscar hoy en Google Maps y qué importar.
 * Funciones puras, sin red ni base de datos.
 */

/** Una búsqueda ya hecha por cualquiera del equipo (historial de Prospectar del CRM). */
export interface PastSearch {
  term: string
  area: string | null
  exhausted: boolean
  lastSearchedAt: string
}

export interface PlannedSearch {
  term: string
  category: string
  /** Lo que va en «Zona»: «Los Caobos, Cúcuta, Norte de Santander». */
  area: string
}

export interface PlanInput {
  terms: ProspectTerm[]
  zones: string[]
  city: string
  region: string
  history: PastSearch[]
  now: Date
}

/** Pasado este tiempo, una zona se puede volver a buscar: abren negocios nuevos. */
export const RESEARCH_AFTER_DAYS = 30

/** «Cúcuta» → «Cúcuta, Norte de Santander»; «Los Caobos» → «Los Caobos, Cúcuta, Norte de Santander». */
export function areaFor(zone: string | null, city: string, region: string): string {
  return [zone, city, region].map((part) => part?.trim()).filter((part): part is string => Boolean(part)).join(', ')
}

/** Igual que la caché del CRM: «Cafeterías» y «cafeterias » son la misma búsqueda. */
export function searchKey(term: string, area: string | null): string {
  const normalize = (text: string | null) =>
    (text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
  return `${normalize(term)}|${normalize(area)}`
}

/**
 * Las búsquedas que tocan, en orden: primero las que nadie ha hecho, alternando tipo de
 * negocio para no gastar el día en uno solo. Se salta lo buscado en los últimos 30 días y
 * lo agotado (Google ya no tiene más páginas), salvo que haya pasado el plazo.
 */
export function planSearches(input: PlanInput): PlannedSearch[] {
  const recent = new Map<string, PastSearch>()
  for (const past of input.history) recent.set(searchKey(past.term, past.area), past)

  const areas = [areaFor(null, input.city, input.region), ...input.zones.map((zone) => areaFor(zone, input.city, input.region))]
  const fresh: PlannedSearch[] = []
  const stale: Array<PlannedSearch & { lastSearchedAt: number }> = []
  // Zona por zona, todos los tipos de negocio: así una tanda corta ya cubre varios rubros.
  for (const area of new Set(areas)) {
    for (const { term, category } of input.terms) {
      const past = recent.get(searchKey(term, area))
      if (!past) {
        fresh.push({ term, category, area })
        continue
      }
      const searchedAt = Date.parse(past.lastSearchedAt)
      if (daysBetween(searchedAt, input.now.getTime()) >= RESEARCH_AFTER_DAYS) {
        stale.push({ term, category, area, lastSearchedAt: searchedAt })
      }
    }
  }
  // Las ya buscadas hace tiempo van después, la más antigua primero.
  stale.sort((a, b) => a.lastSearchedAt - b.lastSearchedAt)
  return [...fresh, ...stale.map(({ term, category, area }) => ({ term, category, area }))]
}

function daysBetween(from: number, to: number): number {
  return Math.floor((to - from) / 86_400_000)
}

/** Un negocio de los resultados de Prospectar. */
export interface FoundPlace {
  placeId: string
  name: string
  businessStatus: string | null
  alreadyInCrm: boolean
  dismissed: boolean
}

export type SkipReason = 'YA_EN_CRM' | 'NO_INTERESA' | 'CERRADO'

/** Los que se importan y por qué se salta el resto. Las cadenas y lo que no es del rubro los filtra la fase 7b. */
export function pickPlaces(places: FoundPlace[], limit: number): { toImport: FoundPlace[]; skipped: Array<{ place: FoundPlace; reason: SkipReason }> } {
  const skipped: Array<{ place: FoundPlace; reason: SkipReason }> = []
  const candidates: FoundPlace[] = []
  for (const place of places) {
    if (place.alreadyInCrm) skipped.push({ place, reason: 'YA_EN_CRM' })
    else if (place.dismissed) skipped.push({ place, reason: 'NO_INTERESA' })
    // Sin estado se importa: Google a veces no lo da y no significa cerrado.
    else if (place.businessStatus && place.businessStatus !== 'OPERATIONAL') skipped.push({ place, reason: 'CERRADO' })
    else candidates.push(place)
  }
  return { toImport: candidates.slice(0, Math.max(0, limit)), skipped }
}

export interface Allowance {
  /** Cuántos negocios se pueden importar en esta tanda. */
  imports: number
  /** Cuántas búsquedas de Google (con cuota) se pueden hacer. */
  searches: number
  /** Por qué no se busca nada, si es el caso. */
  reason: string | null
}

export interface AllowanceInput {
  dailyImports: number
  importedToday: number
  backlogTarget: number
  backlog: number
  searchesPerRun: number
  placesUsed: number
  placesLimit: number
  placesEnabled: boolean
}

/** Margen de la cuota mensual de Places que el bot no toca: queda para buscar a mano. */
export const PLACES_RESERVE = 50

/**
 * Cuánto se puede hacer hoy. No conviene prospectar más de lo que se puede contactar:
 * si ya hay suficientes negocios sin investigar, no se busca.
 */
export function allowanceFor(input: AllowanceInput): Allowance {
  if (!input.placesEnabled) return { imports: 0, searches: 0, reason: 'Google Places no está activado en el CRM.' }
  const searches = Math.min(input.searchesPerRun, input.placesLimit - PLACES_RESERVE - input.placesUsed)
  if (searches <= 0) return { imports: 0, searches: 0, reason: 'Se acabó la cuota del mes de Google Places (se guarda un margen para buscar a mano).' }
  const byDay = input.dailyImports - input.importedToday
  if (byDay <= 0) return { imports: 0, searches: 0, reason: `Ya se importaron ${input.importedToday} negocios hoy (el máximo del día).` }
  const byBacklog = input.backlogTarget - input.backlog
  if (byBacklog <= 0) return { imports: 0, searches: 0, reason: `Ya hay ${input.backlog} negocios sin investigar: no hace falta buscar más por ahora.` }
  return { imports: Math.min(byDay, byBacklog), searches, reason: null }
}

export interface NicheAllowanceInput extends AllowanceInput {
  /** Suma del cupo diario de los nichos en prueba. */
  nicheQuota: number
  nicheImportedToday: number
}

/**
 * Los nichos de Labs en prueba tienen su propio cupo diario y no esperan a que baje la reserva sin
 * investigar: si esperaran, la prueba nunca arrancaría mientras haya negocios de los demás rubros.
 * Siguen valiendo la cuota de Places y el máximo del día.
 */
export function nicheAllowanceFor(input: NicheAllowanceInput): Allowance {
  const general = allowanceFor({ ...input, backlog: 0, backlogTarget: Number.MAX_SAFE_INTEGER })
  if (general.reason) return general
  const byQuota = input.nicheQuota - input.nicheImportedToday
  if (byQuota <= 0) return { imports: 0, searches: 0, reason: `Ya se importaron ${input.nicheImportedToday} negocios de los nichos de Labs hoy (su cupo del día).` }
  return { imports: Math.min(general.imports, byQuota), searches: general.searches, reason: null }
}
