/**
 * Reglas del envío de correos (DISENO.md, sección 11). Funciones puras: sin red ni base de datos.
 * Colombia está en UTC−5 todo el año (sin horario de verano), así que basta con restar 5 horas.
 */

const COLOMBIA_OFFSET_MS = 5 * 3_600_000
const DAY_MS = 86_400_000
const START_HOUR = 8
const END_HOUR = 17
/** Separación al azar entre dos correos: muchos envíos seguidos parecen spam. */
export const MIN_GAP_MINUTES = 4
export const MAX_GAP_MINUTES = 15

interface ColombiaTime {
  /** YYYY-MM-DD en Colombia. */
  date: string
  /** 0 = domingo … 6 = sábado. */
  weekday: number
  /** Hora decimal (8.5 = 8:30). */
  hour: number
}

export function colombiaTime(instant: Date): ColombiaTime {
  const local = new Date(instant.getTime() - COLOMBIA_OFFSET_MS)
  return {
    date: local.toISOString().slice(0, 10),
    weekday: local.getUTCDay(),
    hour: local.getUTCHours() + local.getUTCMinutes() / 60,
  }
}

/** Instante UTC de una hora concreta de un día de Colombia. */
function colombiaInstant(date: string, hour: number): Date {
  return new Date(Date.parse(`${date}T00:00:00Z`) + hour * 3_600_000 + COLOMBIA_OFFSET_MS)
}

/** Inicio y fin (UTC) de un día de Colombia, para contar los correos de ese día. */
export function colombiaDayBounds(date: string): { start: string; end: string } {
  const start = colombiaInstant(date, 0)
  return { start: start.toISOString(), end: new Date(start.getTime() + DAY_MS).toISOString() }
}

export function isBusinessTime(instant: Date): boolean {
  const { weekday, hour } = colombiaTime(instant)
  return weekday >= 1 && weekday <= 5 && hour >= START_HOUR && hour < END_HOUR
}

/** El primer momento hábil desde `instant` (él mismo si ya lo es). */
export function nextBusinessTime(instant: Date): Date {
  if (isBusinessTime(instant)) return instant
  let { date, weekday, hour } = colombiaTime(instant)
  // Antes de las 8 de un día hábil: ese mismo día a las 8. Si no, el siguiente día hábil.
  if (weekday >= 1 && weekday <= 5 && hour < START_HOUR) return colombiaInstant(date, START_HOUR)
  do {
    const next = new Date(Date.parse(`${date}T00:00:00Z`) + DAY_MS)
    date = next.toISOString().slice(0, 10)
    weekday = next.getUTCDay()
  } while (weekday === 0 || weekday === 6)
  return colombiaInstant(date, START_HOUR)
}

/** Semana de calentamiento (0 = primera) desde el día del primer correo real. */
export function warmupWeekIndex(startDate: string | null, today: string): number {
  if (!startDate) return 0
  const days = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / DAY_MS)
  return Math.max(Math.floor(days / 7), 0)
}

export interface SlotInput {
  now: Date
  /** Último correo enviado o programado, para respetar la separación. */
  lastSendAt: Date | null
  /** Correos ya enviados o programados por día de Colombia. */
  usedByDay: (date: string) => number
  /** Cupo de correos de ese día. */
  quotaForDay: (date: string) => number
  /** 0 ≤ random < 1; se inyecta para poder probarlo. */
  random: () => number
}

/** Hasta cuántos días hacia adelante se busca hueco antes de rendirse. */
const MAX_DAYS_AHEAD = 21

/**
 * Cuándo sale el próximo correo: después del último más una separación al azar,
 * en horario hábil y en un día que todavía tenga cupo. null si no hay hueco en 3 semanas.
 */
export function nextSendSlot(input: SlotInput): Date | null {
  const gapMs = (MIN_GAP_MINUTES + input.random() * (MAX_GAP_MINUTES - MIN_GAP_MINUTES)) * 60_000
  const earliest = input.lastSendAt ? new Date(Math.max(input.now.getTime(), input.lastSendAt.getTime() + gapMs)) : input.now
  let candidate = nextBusinessTime(earliest)
  for (let day = 0; day < MAX_DAYS_AHEAD; day++) {
    const { date } = colombiaTime(candidate)
    if (input.usedByDay(date) < input.quotaForDay(date)) return candidate
    // Día lleno: el siguiente día hábil a las 8, más unos minutos al azar para no salir siempre a la misma hora.
    const nextDay = nextBusinessTime(colombiaInstant(date, 24))
    candidate = new Date(nextDay.getTime() + input.random() * 20 * 60_000)
  }
  return null
}
