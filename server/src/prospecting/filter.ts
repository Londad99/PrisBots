import type { CrmLead } from '../crm/types.js'
import type { ContactField, DiscardReason, WebsiteAnalysis } from './crmInvestigation.js'

/**
 * Agente 4 del bot prospector (fase 7b), parte de reglas: lo que se puede decidir sin IA.
 * Funciones puras.
 */

/**
 * Cadenas y franquicias que operan en Colombia: no deciden desde el local, así que no se les
 * escribe. Se comparan palabra por palabra, sin tildes.
 */
const CHAINS = [
  'juan valdez', 'tostao', 'starbucks', 'oma', 'crepes waffles', 'crepes y waffles', 'frisby', 'kfc', 'mcdonalds',
  'mcdonald s', 'burger king', 'el corral', 'presto', 'dunkin', 'mimos', 'mimo s', 'sandwich qbano', 'qbano', 'subway',
  'dominos', 'domino s', 'papa johns', 'papa john s', 'pan pa ya', 'jenos pizza', 'kokoriko', 'la brasa roja',
  'archies', 'archie s', 'popsy', 'cafe quindio', 'buffalo wings', 'el carnal', 'hamburguesas el corral', 'pizza hut',
  'little caesars', 'tim hortons', 'krispy kreme', 'cinnabon', 'helados mimos', 'd1', 'ara', 'exito', 'olimpica',
  'carulla', 'jumbo', 'farmatodo', 'cruz verde', 'la rebaja', 'oxxo',
]

export type RuleVerdict =
  | { decision: 'SEGUIR' }
  | { decision: 'DESCARTAR'; reason: DiscardReason; note: string }

export function words(text: string | null | undefined): string[] {
  return (text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

/** La cadena a la que pertenece el negocio, o null. «Juan Valdez - Diagonal Santander» → «juan valdez». */
export function chainOf(businessName: string): string | null {
  const nameWords = words(businessName)
  for (const chain of CHAINS) {
    const chainWords = chain.split(' ')
    for (let start = 0; start + chainWords.length <= nameWords.length; start++) {
      if (chainWords.every((word, index) => nameWords[start + index] === word)) return chain
    }
  }
  return null
}

export function ruleVerdict(lead: CrmLead, analysis: WebsiteAnalysis): RuleVerdict {
  const chain = chainOf(lead.businessName)
  if (chain) {
    return { decision: 'DESCARTAR', reason: 'OTRO', note: `Cadena o franquicia (${chain}): no decide desde el local.` }
  }
  if (analysis.linkKind === 'WEB_PROPIA' && analysis.reachable && analysis.opportunityLevel === 'BAJO') {
    return { decision: 'DESCARTAR', reason: 'YA_TIENE_BUENA_WEB', note: 'Tiene web propia en buen estado: el análisis no encontró problemas importantes.' }
  }
  const found = analysis.found
  const anyContact = [lead.phone, lead.whatsapp, lead.email, lead.instagram, lead.facebook, found.phone, found.whatsapp, found.email, found.instagram, found.facebook]
    .some((value) => Boolean(value?.trim()))
  if (!anyContact) {
    return { decision: 'DESCARTAR', reason: 'SIN_DATOS_DE_CONTACTO', note: 'Sin teléfono, WhatsApp, correo ni redes, ni en Google Maps ni buscando en internet.' }
  }
  return { decision: 'SEGUIR' }
}

/** Palabras que no distinguen a un negocio de otro (igual que el buscador de redes del CRM). */
const GENERIC = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'y', 'the', 'and', 'restaurante', 'restaurant', 'bar', 'cafe', 'cafeteria',
  'coffee', 'panaderia', 'pasteleria', 'reposteria', 'heladeria', 'pizzeria', 'comidas', 'rapidas', 'bistro', 'brunch',
  'bakery', 'shop', 'store', 'tienda', 'cucuta', 'premium', 'gourmet', 'express', 'pan',
])

/** El perfil o el correo lleva el nombre del negocio: «instagram.com/vento.co» para «Vento Café». */
export function namesBusiness(value: string, businessName: string): boolean {
  const compact = words(value).join('')
  const distinctive = words(businessName).filter((word) => word.length >= 3 && !GENERIC.has(word))
  if (distinctive.length === 0) return compact.includes(words(businessName).join(''))
  return distinctive.some((word) => compact.includes(word))
}

const FOUND_FIELDS: Array<[ContactField, keyof WebsiteAnalysis['found'], keyof CrmLead]> = [
  ['EMAIL', 'email', 'email'],
  ['PHONE', 'phone', 'phone'],
  ['WHATSAPP', 'whatsapp', 'whatsapp'],
  ['INSTAGRAM', 'instagram', 'instagram'],
  ['FACEBOOK', 'facebook', 'facebook'],
  ['TIKTOK', 'tiktok', 'tiktok'],
  ['LINKEDIN', 'linkedin', 'linkedin'],
]
/** Lo que puede salir de buscar en internet: se copia solo si lleva el nombre del negocio. */
const SEARCHABLE = new Set<ContactField>(['EMAIL', 'INSTAGRAM', 'FACEBOOK', 'TIKTOK'])

/**
 * Agente 3 (verificación): qué datos encontrados se copian a la ficha. Nunca pisa lo que ya
 * tiene, y la web nunca se copia (un Drive o un Linktree no son su web).
 */
export function contactFieldsToApply(lead: CrmLead, analysis: WebsiteAnalysis): ContactField[] {
  const fields: ContactField[] = []
  for (const [field, foundKey, leadKey] of FOUND_FIELDS) {
    const value = analysis.found[foundKey]
    if (typeof value !== 'string' || !value.trim()) continue
    const current = lead[leadKey]
    if (typeof current === 'string' && current.trim()) continue
    if (analysis.found.bySearch && SEARCHABLE.has(field) && !namesBusiness(value, lead.businessName)) continue
    fields.push(field)
  }
  return fields
}
