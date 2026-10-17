import type { Channel, LeadState } from '../db/leadState.js'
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
export function chooseChannel(dossier: Dossier): Channel {
  if (dossier.email) return 'EMAIL'
  if (colombianMobile(dossier.whatsapp) ?? colombianMobile(dossier.phone)) return 'WHATSAPP'
  if (dossier.socials.instagramHandle) return 'INSTAGRAM'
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

export interface DailyQuotas {
  email: number
  assisted: number
}

/**
 * Elige los negocios de hoy: los de mayor prioridad hasta llenar cada cupo
 * (correo por un lado; WhatsApp e Instagram juntos por otro). El resto espera.
 */
export function selectForToday(states: LeadState[], quotas: DailyQuotas): Map<number, 'SELECCIONADO' | 'EN_ESPERA'> {
  const ranked = states
    .filter((state) => state.channel !== 'NONE' && state.priorityScore !== null)
    .sort((a, b) => (b.priorityScore ?? 0) - (a.priorityScore ?? 0) || a.leadId - b.leadId)
  const remaining = { ...quotas }
  const result = new Map<number, 'SELECCIONADO' | 'EN_ESPERA'>()
  for (const state of ranked) {
    const group = state.channel === 'EMAIL' ? 'email' : 'assisted'
    if (remaining[group] > 0) {
      remaining[group]--
      result.set(state.leadId, 'SELECCIONADO')
    } else {
      result.set(state.leadId, 'EN_ESPERA')
    }
  }
  return result
}
