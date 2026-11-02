import type { Channel, LeadState } from '../db/leadState.js'
import type { DraftRecord } from '../db/drafts.js'
import type { Dossier } from '../intake/dossier.js'

/**
 * Reglas del priorizador (agente 5, código): canal, prioridad y selección del día.
 * Funciones puras: sin red ni base de datos.
 */

/** Móvil colombiano: 10 dígitos que empiezan por 3, con o sin el prefijo 57. */
export function colombianMobile(raw: string | null): string | null {
  const digits = raw?.replace(/\D/g, '') ?? ''
  const local = digits.length === 12 && digits.startsWith('57') ? digits.slice(2) : digits
  return /^3\d{9}$/.test(local) ? `57${local}` : null
}

/** Negocios de comida: su WhatsApp casi siempre es la línea de pedidos y domicilios. */
const FOOD_BUSINESS = /restaurante|caf[eé]|cafeter|panader|pasteler|reposter|helader|gelater|comida|pizz|hamburgues|asadero|parrilla|brunch|bakery|coffee|steak|postres|domicilio/i
const WHATSAPP_FOR_ORDERS = /(pedid|domicili|reserv|orden)[^.\n]{0,40}whats|whats[^.\n]{0,40}(pedid|domicili|reserv|orden)/i
const INSTAGRAM_FOR_ORDERS = /(pedid|domicili|reserv|orden)[^.\n]{0,25}(instagram|\bdm\b|directo)|(instagram|\bdm\b)[^.\n]{0,25}(pedid|domicili|reserv|orden)/i

/**
 * ¿Ese canal es por donde el negocio recibe pedidos? Venderle por ahí es escribirle al empleado
 * que atiende a los clientes: lo ignoran o lo reportan como spam, y la cuenta de Prismond se quema.
 */
export function isOrderLine(dossier: Dossier, channel: 'WHATSAPP' | 'INSTAGRAM'): boolean {
  const texts = [dossier.description, dossier.notes, dossier.research?.orderChannelNotes].filter(Boolean).join('\n')
  if (channel === 'INSTAGRAM') return INSTAGRAM_FOR_ORDERS.test(texts)
  return isFoodBusiness(dossier) || WHATSAPP_FOR_ORDERS.test(texts) || /whatsapp/i.test(dossier.research?.orderChannelNotes ?? '')
}

/** Por su categoría, su nombre o lo que dice Google en las notas de la importación. */
export function isFoodBusiness(dossier: Pick<Dossier, 'category' | 'businessName' | 'notes'>): boolean {
  return FOOD_BUSINESS.test([dossier.category, dossier.businessName, dossier.notes].filter(Boolean).join(' '))
}

/**
 * Canal del primer contacto (DISENO.md, sección 10 bis), decidido con el dueño el 2026-10-25:
 * correo → WhatsApp que no sea de pedidos → Instagram (aunque reciba pedidos) → el WhatsApp de
 * pedidos, como último recurso. Nadie que tenga por dónde escribirle se queda sin canal.
 */
export function chooseChannel(dossier: Dossier): Channel {
  if (dossier.email) return 'EMAIL'
  const mobile = colombianMobile(dossier.whatsapp) ?? colombianMobile(dossier.phone)
  if (mobile && !isOrderLine(dossier, 'WHATSAPP')) return 'WHATSAPP'
  if (dossier.socials.instagramHandle) return 'INSTAGRAM'
  return mobile ? 'WHATSAPP' : 'NONE'
}

/** Prioridad 0–100: media ponderada; responseWeight es el % que pesa la respuesta. */
export function priorityScore(valueScore: number, responseScore: number, responseWeight: number): number {
  const weight = Math.min(Math.max(responseWeight, 0), 100) / 100
  return Math.round((responseScore * weight + valueScore * (1 - weight)) * 10) / 10
}

/** Una puntuación se reutiliza si la ficha y el canal no cambiaron y tiene menos de 7 días. */
export const RESCORE_AFTER_DAYS = 7

export function needsScoring(previous: LeadState | null, dossierHash: string, now: Date): boolean {
  if (!previous?.scoredAt || previous.valueScore === null || previous.responseScore === null) return true
  if (previous.dossierHash !== dossierHash) return true
  const ageDays = (now.getTime() - new Date(previous.scoredAt).getTime()) / 86_400_000
  return ageDays >= RESCORE_AFTER_DAYS
}

/** Correos permitidos hoy según la semana de calentamiento (0 = primera semana). */
export function emailQuotaForWeek(schedule: number[], weekIndex: number): number {
  if (schedule.length === 0) return 0
  return schedule[Math.min(Math.max(weekIndex, 0), schedule.length - 1)] ?? 0
}

/** Etapas que el priorizador no toca: ya hay un mensaje en marcha, en la bandeja o enviado, o decidiste no contactar. */
export const LOCKED_STAGES: ReadonlySet<LeadState['stage']> = new Set([
  'EN_REDACCION', 'LISTO_PARA_ENVIAR', 'CONTACTADO', 'DESCARTADO',
  'RESPONDIO', 'MAS_ADELANTE', 'NO_INTERESADO', 'BAJA', 'REBOTADO', 'SEGUIMIENTO_PENDIENTE', 'SIN_RESPUESTA',
])

export interface DailyQuotas {
  email: number
  assisted: number
}

/**
 * Elige los negocios de hoy: los de mayor prioridad hasta llenar cada cupo
 * (correo por un lado; WhatsApp e Instagram juntos por otro). El resto espera.
 */
export function selectForToday(
  states: LeadState[],
  quotas: DailyQuotas,
  minResponseScore = 0,
  /** Lo que queda hoy a cada nicho de Labs en prueba (id del paquete → negocios). */
  nicheQuotas: Record<string, number> = {},
): Map<number, 'SELECCIONADO' | 'EN_ESPERA'> {
  // Los aplazados (4 intentos rechazados) van al final de la cola.
  const postponedLast = (state: LeadState) => (state.stage === 'APLAZADO' ? 1 : 0)
  const ranked = states
    .filter((state) => state.channel !== 'NONE' && state.priorityScore !== null && !LOCKED_STAGES.has(state.stage))
    .sort(
      (a, b) =>
        postponedLast(a) - postponedLast(b) || (b.priorityScore ?? 0) - (a.priorityScore ?? 0) || a.leadId - b.leadId,
    )
  const remaining = { ...quotas }
  const nicheRemaining = { ...nicheQuotas }
  const result = new Map<number, 'SELECCIONADO' | 'EN_ESPERA'>()
  for (const state of ranked) {
    const group = state.channel === 'EMAIL' ? 'email' : 'assisted'
    const niche = state.likelyPackage !== null && state.likelyPackage in nicheRemaining ? state.likelyPackage : null
    if (niche !== null) {
      // El nicho tiene su propio cupo y la prueba necesita a todos (sin el mínimo de respuesta);
      // un correo sigue respetando el calentamiento del correo.
      const fits = (nicheRemaining[niche] ?? 0) > 0 && (group !== 'email' || remaining.email > 0)
      if (fits) {
        nicheRemaining[niche] = (nicheRemaining[niche] ?? 0) - 1
        if (group === 'email') remaining.email--
      }
      result.set(state.leadId, fits ? 'SELECCIONADO' : 'EN_ESPERA')
      continue
    }
    // Con una probabilidad de respuesta muy baja no se gasta el cupo: espera a la próxima puntuación.
    if (remaining[group] > 0 && (state.responseScore ?? 0) >= minResponseScore) {
      remaining[group]--
      result.set(state.leadId, 'SELECCIONADO')
    } else {
      result.set(state.leadId, 'EN_ESPERA')
    }
  }
  return result
}

/** Lo que queda hoy a cada nicho: su cupo menos sus mensajes enviados hoy o esperando en la bandeja. */
export function remainingNicheQuotas(niches: Array<{ id: string; dailyQuota: number }>, used: Array<Pick<DraftRecord, 'packageId'>>): Record<string, number> {
  return Object.fromEntries(niches.map((niche) => [niche.id, Math.max(niche.dailyQuota - used.filter((draft) => draft.packageId === niche.id).length, 0)]))
}

/** Lo que queda del cupo de hoy: se descuentan los enviados hoy y los que ya esperan en la bandeja. */
export function remainingQuotas(quotas: DailyQuotas, used: Array<Pick<DraftRecord, 'channel'>>): DailyQuotas {
  const email = used.filter((draft) => draft.channel === 'EMAIL').length
  return { email: Math.max(quotas.email - email, 0), assisted: Math.max(quotas.assisted - (used.length - email), 0) }
}
