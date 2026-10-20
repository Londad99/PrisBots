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

/** Canal del primer contacto (DISENO.md, sección 10 bis): correo, WhatsApp asistido, Instagram asistido o ninguno. */
/**
 * Correo → Instagram → WhatsApp. El WhatsApp que sale en Google Maps suele ser la línea de
 * pedidos, que atiende un empleado y no el dueño: va de último, solo si no hay otra vía.
 */
export function chooseChannel(dossier: Dossier): Channel {
  if (dossier.email) return 'EMAIL'
  if (dossier.socials.instagramHandle) return 'INSTAGRAM'
  if (colombianMobile(dossier.whatsapp) ?? colombianMobile(dossier.phone)) return 'WHATSAPP'
  return 'NONE'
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
  const result = new Map<number, 'SELECCIONADO' | 'EN_ESPERA'>()
  for (const state of ranked) {
    const group = state.channel === 'EMAIL' ? 'email' : 'assisted'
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

/** Lo que queda del cupo de hoy: se descuentan los enviados hoy y los que ya esperan en la bandeja. */
export function remainingQuotas(quotas: DailyQuotas, used: Array<Pick<DraftRecord, 'channel'>>): DailyQuotas {
  const email = used.filter((draft) => draft.channel === 'EMAIL').length
  return { email: Math.max(quotas.email - email, 0), assisted: Math.max(quotas.assisted - (used.length - email), 0) }
}
