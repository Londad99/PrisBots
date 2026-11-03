import { crm } from '../crm/crmClient.js'
import type { FoundPlace, PastSearch } from './rules.js'

/** Prospectar del CRM visto por el bot: buscar en Google Maps, importar y medir la cuota. */

export const COUNTRY = 'CO'
/** El historial del CRM pagina de 100 en 100; con 5 páginas sobra para varios meses. */
const HISTORY_PAGES = 5

export interface PlacesUsage {
  used: number
  limit: number
  enabled: boolean
  exhausted: boolean
}

export interface PlacesSearchPage {
  results: Array<FoundPlace & { address: string | null; phone: string | null; website: string | null }>
  fromCache: boolean
  nextPageToken: string | null
  usage: PlacesUsage
}

interface PageResponse<T> {
  content: T[]
  totalElements: number
  totalPages: number
}

export const placesUsage = () => crm.get<PlacesUsage>('/api/places/usage')

export async function searchHistory(): Promise<PastSearch[]> {
  const history: PastSearch[] = []
  for (let page = 0; page < HISTORY_PAGES; page++) {
    const response = await crm.get<PageResponse<PastSearch>>(`/api/places/searches?countryCode=${COUNTRY}&page=${page}&size=100`)
    history.push(...response.content)
    if (page + 1 >= response.totalPages) break
  }
  return history
}

export function searchPlaces(term: string, area: string, page: number, pageToken: string | null): Promise<PlacesSearchPage> {
  const params = new URLSearchParams({ q: term, area, countryCode: COUNTRY, page: String(page) })
  if (pageToken) params.set('pageToken', pageToken)
  return crm.get<PlacesSearchPage>(`/api/places/search?${params}`)
}

export interface ImportResult {
  created: Array<{ id: number; businessName: string }>
  skipped: Array<{ placeId: string; name: string; reason: string }>
}

export function importPlaces(input: {
  term: string
  area: string
  placeIds: string[]
  categoryId: number
  ownerId: number
  city: string
}): Promise<ImportResult> {
  return crm.post<ImportResult>('/api/places/import', {
    query: input.term,
    area: input.area,
    countryCode: COUNTRY,
    placeIds: input.placeIds,
    categoryId: input.categoryId,
    ownerId: input.ownerId,
    city: input.city,
  })
}

/** id de cada categoría activa por nombre, sin tildes ni mayúsculas: «restaurante» → 1. */
export async function categoryIds(): Promise<Map<string, number>> {
  const categories = await crm.get<Array<{ id: number; name: string; active: boolean }>>('/api/categories')
  return new Map(categories.filter((category) => category.active).map((category) => [categoryKey(category.name), category.id]))
}

export function categoryKey(name: string): string {
  return name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

export async function botUserId(): Promise<number> {
  return (await crm.get<{ id: number }>('/api/auth/me')).id
}

export interface CategoryLead {
  id: number
  businessName: string
  city: string | null
  createdAt: string
}

/** Negocios de una categoría del CRM, los más nuevos primero (hasta `max`). */
export async function leadsInCategory(categoryId: number, max = 200): Promise<CategoryLead[]> {
  const leads: CategoryLead[] = []
  for (let page = 0; leads.length < max; page++) {
    const response = await crm.get<PageResponse<CategoryLead>>(`/api/leads?categoryId=${categoryId}&sort=createdAt,desc&page=${page}&size=100`)
    leads.push(...response.content)
    if (page + 1 >= response.totalPages) break
  }
  return leads.slice(0, max)
}

/** Negocios del bot que siguen en Nuevo sin investigar: la reserva por trabajar. */
export async function botBacklog(ownerId: number): Promise<number> {
  const page = await crm.get<PageResponse<unknown>>(`/api/leads?ownerId=${ownerId}&status=NUEVO&researched=false&size=1`)
  return page.totalElements
}
