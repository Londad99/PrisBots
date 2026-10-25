import { MODELS } from '../config/models.js'
import { tokenUseSince, type TokenUse } from '../db/leadState.js'
import { settingsSnapshot } from '../settings/settingsStore.js'
import { BACKUP_ROLES } from './groq.js'
import { isExhausted } from './groqLimits.js'

/**
 * Cupo del día de Groq, contado por nosotros con el registro de llamadas (sobrevive a reinicios).
 * Groq cuenta los tokens del día por key y por modelo en una ventana móvil de 24 h. Saber cuánto
 * queda permite no empezar lo que no se va a poder terminar y repartir el cupo entre etapas.
 */

/** Tokens por día y por key de la capa gratuita, para los modelos que se agotan (el principal). */
export const DAILY_TOKENS: Record<string, number> = { [MODELS.writer]: 200_000 }
const PRIMARY_ROLES = ['A', 'B', 'C'] as const

/** A, B y C, más las de respaldo que estén configuradas: todas suman al cupo del día. */
export function keyRoles(): string[] {
  const settings = settingsSnapshot()
  return [...PRIMARY_ROLES, ...BACKUP_ROLES.filter((role) => settings?.[`groqKey${role}`])]
}
const WINDOW_MS = 24 * 3_600_000

/** Lo que gasta, más o menos, cada unidad de trabajo en el modelo principal (medido el 2026-10-25). */
export const COST = { message: 12_000, investigation: 8_000 }
/** Lo que se aparta para redactar nunca pasa de esta parte del cupo total: investigar también hace falta. */
const MAX_COMPOSE_RESERVE = 0.6

function usedByKey(uses: TokenUse[]): Record<string, number> {
  const used: Record<string, number> = Object.fromEntries(keyRoles().map((role) => [role, 0]))
  for (const use of uses) used[use.keyRole] = (used[use.keyRole] ?? 0) + use.tokens
  return used
}

const totalLeft = (used: Record<string, number>, limit: number) =>
  keyRoles().reduce((sum, role) => sum + Math.max(0, limit - (used[role] ?? 0)), 0)

/** Tokens que le quedan a cada key en la ventana (sin bajar de cero). */
export function remainingByKey(uses: TokenUse[], limit: number): Record<string, number> {
  const used = usedByKey(uses)
  return Object.fromEntries(keyRoles().map((role) => [role, Math.max(0, limit - (used[role] ?? 0))]))
}

/** Cuándo vuelven a sumar `needed` tokens las keys, a medida que las llamadas salen de la ventana. */
export function freesAt(uses: TokenUse[], limit: number, needed: number): number | null {
  const used = usedByKey(uses)
  for (const use of uses) {
    used[use.keyRole] = (used[use.keyRole] ?? 0) - use.tokens
    if (totalLeft(used, limit) >= needed) return new Date(use.at).getTime() + WINDOW_MS
  }
  return null
}

/** Lo que se aparta para redactar lo pendiente antes de seguir investigando. */
export function composeReserve(pendingMessages: number, limit: number): number {
  return Math.min(pendingMessages * COST.message, MAX_COMPOSE_RESERVE * limit * keyRoles().length)
}

function usesInWindow(model: string, now: number): TokenUse[] {
  return tokenUseSince(model, new Date(now - WINDOW_MS).toISOString())
}

/** Tokens que quedan hoy entre las tres keys, o null si el modelo no tiene cupo del día conocido. */
export function dailyRemaining(model: string = MODELS.writer, now = Date.now()): number | null {
  const limit = DAILY_TOKENS[model]
  if (limit === undefined) return null
  const remaining = remainingByKey(usesInWindow(model, now), limit)
  // Si Groq ya apartó una key (429 del día), no cuenta aunque nuestras cuentas digan otra cosa.
  return keyRoles().reduce((sum, role) => sum + (isExhausted(role, model, now) ? 0 : (remaining[role] ?? 0)), 0)
}

/** Si no alcanzan `needed` tokens, hasta cuándo esperar; null si alcanzan. */
export function budgetPausedUntil(needed: number, model: string = MODELS.writer, now = Date.now()): number | null {
  const limit = DAILY_TOKENS[model]
  const remaining = dailyRemaining(model, now)
  if (limit === undefined || remaining === null || remaining >= needed) return null
  return freesAt(usesInWindow(model, now), limit, needed) ?? now + 3_600_000
}

/** ¿Alcanza el cupo para investigar uno más sin quitarle lo que necesita la redacción pendiente? */
export function canInvestigate(pendingMessages: number, model: string = MODELS.writer, now = Date.now()): boolean {
  const limit = DAILY_TOKENS[model]
  const remaining = dailyRemaining(model, now)
  if (limit === undefined || remaining === null) return true
  return remaining - COST.investigation >= composeReserve(pendingMessages, limit)
}

export interface KeyUsage {
  key: string
  /** Tokens del modelo principal en las últimas 24 h, y su tope diario. */
  used: number
  limit: number
  /** Tokens del modelo del revisor (qwen) en las últimas 24 h: tiene su propio cupo, más holgado. */
  reviewerUsed: number
  /** Groq ya respondió que esa key no tiene cupo del día. */
  exhausted: boolean
}

/** Cuánto lleva gastado cada key: sale del registro de llamadas, no le pregunta nada a Groq. */
export function usageReport(now = Date.now()): KeyUsage[] {
  const limit = DAILY_TOKENS[MODELS.writer] ?? 0
  const main = usedByKey(usesInWindow(MODELS.writer, now))
  const reviewer = usedByKey(usesInWindow(MODELS.reviewer, now))
  return keyRoles().map((key) => ({
    key,
    used: main[key] ?? 0,
    limit,
    reviewerUsed: reviewer[key] ?? 0,
    exhausted: isExhausted(key, MODELS.writer, now),
  }))
}
