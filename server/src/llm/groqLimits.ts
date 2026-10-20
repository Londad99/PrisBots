/**
 * Cupos de Groq por key y por modelo (la capa gratuita los cuenta por separado):
 * - por minuto (tokens y peticiones): se respeta esperando, con lo que Groq informa en cada respuesta;
 * - por día: la key se aparta para ese modelo hasta que Groq dice que se renueva.
 * Las llamadas a una misma key y modelo hacen fila, para que varias etapas a la vez no se pisen.
 * El estado vive en memoria: al reiniciar PrisBots se vuelve a aprender con la primera respuesta.
 */

/** Por debajo de esto, se espera a que se renueve el minuto antes de llamar (una llamada típica usa 2.000–6.000). */
export const MIN_TOKENS_TO_CALL = 6_000
/** Nunca se espera más de esto por el límite por minuto: si Groq pide más, algo raro pasa y se reintenta. */
const MAX_MINUTE_WAIT_MS = 65_000

interface Lane {
  queue: Promise<void>
  remainingTokens: number | null
  tokensResetAt: number
  exhaustedUntil: number
}

const lanes = new Map<string, Lane>()

function lane(keyRole: string, model: string): Lane {
  const id = `${keyRole}|${model}`
  let current = lanes.get(id)
  if (!current) {
    current = { queue: Promise.resolve(), remainingTokens: null, tokensResetAt: 0, exhaustedUntil: 0 }
    lanes.set(id, current)
  }
  return current
}

/** «7m12.5s», «1h2m3s», «12.3s», «250ms» → milisegundos. */
export function parseDuration(text: string | null | undefined): number | null {
  if (!text) return null
  const units: Record<string, number> = { h: 3_600_000, m: 60_000, s: 1_000, ms: 1 }
  let total = 0
  let matched = false
  for (const match of text.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) {
    total += Number(match[1]) * (units[match[2] ?? 's'] ?? 0)
    matched = true
  }
  return matched ? Math.round(total) : null
}

/** El 429 de Groq dice qué límite se pasó: «… on tokens per day (TPD) …» o «… per minute (TPM) …». */
export function limitKind(message: string): 'DAY' | 'MINUTE' {
  return /per day|\(TPD\)|\(RPD\)/i.test(message) ? 'DAY' : 'MINUTE'
}

/** «Please try again in 7m12.5s» → ms; si no lo dice, null. */
export function tryAgainIn(message: string): number | null {
  const match = message.match(/try again in ([\d.hms]+)/i)
  return parseDuration(match?.[1])
}

export function isExhausted(keyRole: string, model: string, now = Date.now()): boolean {
  return lane(keyRole, model).exhaustedUntil > now
}

export function markExhausted(keyRole: string, model: string, untilMs: number): void {
  lane(keyRole, model).exhaustedUntil = untilMs
}

/** Hasta cuándo no hay ninguna de estas keys con cupo del día para el modelo, o null si alguna tiene. */
export function exhaustedUntil(keyRoles: string[], model: string, now = Date.now()): number | null {
  const untils = keyRoles.map((role) => lane(role, model).exhaustedUntil)
  if (untils.length === 0 || untils.some((until) => until <= now)) return null
  return Math.min(...untils)
}

/** Lo que dice Groq de los tokens del minuto en cada respuesta (también en los 429). */
export function updateFromHeaders(keyRole: string, model: string, headers: Headers, now = Date.now()): void {
  const remaining = Number(headers.get('x-ratelimit-remaining-tokens'))
  const reset = parseDuration(headers.get('x-ratelimit-reset-tokens'))
  const current = lane(keyRole, model)
  if (Number.isFinite(remaining) && headers.get('x-ratelimit-remaining-tokens') !== null) current.remainingTokens = remaining
  if (reset !== null) current.tokensResetAt = now + reset
}

/** Cuánto esperar antes de llamar para no pasarse del minuto. */
export function minuteWaitMs(keyRole: string, model: string, now = Date.now()): number {
  const current = lane(keyRole, model)
  if (current.remainingTokens === null || current.remainingTokens >= MIN_TOKENS_TO_CALL) return 0
  return Math.min(Math.max(current.tokensResetAt - now, 0), MAX_MINUTE_WAIT_MS)
}

/** Corre la llamada en la fila de esa key y modelo, esperando antes si el minuto no alcanza. */
export function inLane<T>(keyRole: string, model: string, call: () => Promise<T>): Promise<T> {
  const current = lane(keyRole, model)
  const run = current.queue.then(async () => {
    const wait = minuteWaitMs(keyRole, model)
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    return call()
  })
  // La fila sigue aunque esta llamada falle.
  current.queue = run.then(() => undefined, () => undefined)
  return run
}

/** Solo para las pruebas. */
export function resetLanes(): void {
  lanes.clear()
}
