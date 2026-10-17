import { colombiaTime } from '../sending/rules.js'

/**
 * Secuencia de contacto (DISENO.md, sección 10): primer mensaje el día 0 y toques los días
 * 3, 7 y 14 si no responde. Una semana después del último toque, termina sin respuesta.
 * Funciones puras: sin red ni base de datos.
 */

/** Día (desde el primer mensaje) de cada toque: índice = número de toque. */
export const TOUCH_DAYS = [0, 3, 7, 14] as const
export const LAST_TOUCH = TOUCH_DAYS.length - 1
/** Días de espera tras el último toque antes de dar la secuencia por terminada. */
export const FINAL_WAIT_DAYS = 7

export interface SentTouch {
  touch: number
  sentAt: string
}

export type SequenceDecision = { kind: 'TOUCH'; touch: number } | { kind: 'FINISH' } | { kind: 'WAIT' }

/** Días de calendario de Colombia entre dos instantes (no horas: un mensaje del lunes a las 4 p. m. y otro del jueves a las 9 a. m. están a 3 días). */
export function colombiaDaysBetween(from: Date, to: Date): number {
  const start = Date.parse(`${colombiaTime(from).date}T00:00:00Z`)
  const end = Date.parse(`${colombiaTime(to).date}T00:00:00Z`)
  return Math.round((end - start) / 86_400_000)
}

export function nextSequenceStep(thread: SentTouch[], now: Date): SequenceDecision {
  if (thread.length === 0) return { kind: 'WAIT' }
  const first = thread.find((item) => item.touch === 0) ?? thread[0]
  const last = thread.reduce((latest, item) => (item.touch > latest.touch ? item : latest))
  if (!first || !last) return { kind: 'WAIT' }

  if (last.touch >= LAST_TOUCH) {
    return colombiaDaysBetween(new Date(last.sentAt), now) >= FINAL_WAIT_DAYS ? { kind: 'FINISH' } : { kind: 'WAIT' }
  }
  const nextTouch = last.touch + 1
  const dueDay = TOUCH_DAYS[nextTouch] ?? Number.POSITIVE_INFINITY
  return colombiaDaysBetween(new Date(first.sentAt), now) >= dueDay ? { kind: 'TOUCH', touch: nextTouch } : { kind: 'WAIT' }
}

/** Asunto del toque por correo: en el mismo hilo que el primero. */
export function threadSubject(firstSubject: string | null): string {
  const subject = (firstSubject ?? 'Prismond').trim()
  return /^re:/i.test(subject) ? subject : `Re: ${subject}`
}
