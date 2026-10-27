import { listDrafts, type DraftRecord } from '../db/drafts.js'
import { bouncedDraftIds, getValue, setValue } from '../db/inbox.js'

/**
 * Freno por rebotes (idea de Harvey): muchos correos que rebotan le dicen a Gmail y a Outlook
 * que la lista es mala, y el dominio termina en spam para siempre. Si de los últimos
 * WINDOW correos en frío rebotan MAX_BOUNCES o más (≥3 %), se pausan los correos en frío
 * hasta que lo reanudes. Las respuestas a quien escribió siguen saliendo.
 * Al reanudar se empieza a contar de cero: los rebotes viejos ya se revisaron.
 */

export const WINDOW = 100
export const MAX_BOUNCES = 3
const PAUSE_KEY = 'coldEmailPause'
const COUNT_FROM_KEY = 'bounceCountFrom'

export interface ColdEmailPause {
  reason: string
  since: string
}

export interface BounceStats {
  sent: number
  bounced: number
}

/** Los correos en frío ya enviados, del más reciente al más antiguo, desde que se empezó a contar. */
function coldEmailsSent(countFrom: string | null): DraftRecord[] {
  return listDrafts(['ENVIADO'])
    .filter((draft) => draft.channel === 'EMAIL' && draft.kind === 'CONTACTO' && (draft.sentAt ?? '') >= (countFrom ?? ''))
    .sort((a, b) => (b.sentAt ?? '').localeCompare(a.sentAt ?? ''))
    .slice(0, WINDOW)
}

export function bounceStats(): BounceStats {
  const sent = coldEmailsSent(getValue(COUNT_FROM_KEY))
  const bounced = bouncedDraftIds()
  return { sent: sent.length, bounced: sent.filter((draft) => bounced.has(draft.id)).length }
}

export function shouldPause(stats: BounceStats): boolean {
  return stats.bounced >= MAX_BOUNCES
}

export function coldEmailPause(): ColdEmailPause | null {
  const stored = getValue(PAUSE_KEY)
  if (!stored) return null
  try {
    return JSON.parse(stored) as ColdEmailPause
  } catch {
    return null
  }
}

/** Tras cada rebote: si se pasó del límite, se pausan los correos en frío. Devuelve si quedó pausado. */
export function checkBounceRate(now = new Date()): boolean {
  if (coldEmailPause()) return true
  const stats = bounceStats()
  if (!shouldPause(stats)) return false
  const pause: ColdEmailPause = {
    reason: `Rebotaron ${stats.bounced} de los últimos ${stats.sent} correos en frío. Revisa de dónde salen esas direcciones antes de seguir.`,
    since: now.toISOString(),
  }
  setValue(PAUSE_KEY, JSON.stringify(pause))
  return true
}

export function resumeColdEmails(now = new Date()): void {
  setValue(PAUSE_KEY, '')
  setValue(COUNT_FROM_KEY, now.toISOString())
}
