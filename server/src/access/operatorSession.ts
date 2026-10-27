import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { getValue, setValue } from '../db/inbox.js'

/**
 * La operadora entra con un PIN de 4 números. Al acertarlo queda una cookie (30 días) que
 * vale mientras el PIN no cambie: así las imágenes y el archivo, que el navegador pide
 * sin cabeceras propias, también pasan. 5 fallos seguidos bloquean esa IP 15 minutos.
 */

export const OPERATOR_COOKIE = 'prisbots_operadora'
export const COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60
const MAX_FAILS = 5
const LOCK_MS = 15 * 60_000
const SECRET_KEY = 'operatorCookieSecret'

interface Attempts {
  fails: number
  lockedUntil: number
}

const attempts = new Map<string, Attempts>()

function cookieSecret(): string {
  const stored = getValue(SECRET_KEY)
  if (stored) return stored
  const created = randomBytes(32).toString('hex')
  setValue(SECRET_KEY, created)
  return created
}

/** El valor de la cookie: depende del PIN, así que cambiar el PIN cierra todas las sesiones. */
export function sessionToken(pin: string, secret = cookieSecret()): string {
  return createHmac('sha256', secret).update(`operadora:${pin}`).digest('hex')
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function readCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return null
}

export function hasValidSession(cookieHeader: string | undefined, pin: string): boolean {
  const token = readCookie(cookieHeader, OPERATOR_COOKIE)
  return Boolean(pin && token && sameText(token, sessionToken(pin)))
}

export type PinResult = { ok: true; token: string } | { ok: false; message: string }

export function tryPin(client: string, typed: string, pin: string, now = Date.now()): PinResult {
  if (!pin) return { ok: false, message: 'Aún no hay PIN de operadora: hay que ponerlo en Ajustes de PrisBots.' }
  const current = attempts.get(client) ?? { fails: 0, lockedUntil: 0 }
  if (current.lockedUntil > now) {
    const minutes = Math.ceil((current.lockedUntil - now) / 60_000)
    return { ok: false, message: `Demasiados intentos. Prueba de nuevo en ${minutes} min.` }
  }
  if (sameText(typed, pin)) {
    attempts.delete(client)
    return { ok: true, token: sessionToken(pin) }
  }
  const fails = current.fails + 1
  attempts.set(client, fails >= MAX_FAILS ? { fails: 0, lockedUntil: now + LOCK_MS } : { fails, lockedUntil: 0 })
  return { ok: false, message: fails >= MAX_FAILS ? 'Demasiados intentos. Prueba de nuevo en 15 min.' : 'PIN incorrecto.' }
}
