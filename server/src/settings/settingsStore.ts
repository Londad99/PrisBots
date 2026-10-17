import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

/**
 * Ajustes de PrisBots, editables desde la interfaz.
 * Se guardan en PrisBots/data/settings.json, que está en .gitignore:
 * todo es local y el servidor solo escucha en 127.0.0.1.
 */

export const SECRET_FIELDS = ['crmBotPassword', 'groqKeyA', 'groqKeyB', 'groqKeyC', 'braveApiKey', 'smtpPassword'] as const
export type SecretField = (typeof SECRET_FIELDS)[number]

export interface Settings {
  crmApiUrl: string
  crmBotEmail: string
  crmBotPassword: string
  groqKeyA: string
  groqKeyB: string
  groqKeyC: string
  braveApiKey: string
  ollamaUrl: string
  /** true = no se envía nada real. */
  dryRun: boolean
  /** Correos al día por semana de calentamiento (semana 1, 2, 3 y de la 4 en adelante). */
  emailWarmupSchedule: number[]
  /** Mensajes asistidos (WhatsApp + Instagram) al día. */
  assistedDailyLimit: number
  /** Peso de la puntuación de respuesta en la prioridad, en %. El resto es el valor. */
  responseWeight: number
  /** Probabilidad de respuesta mínima para entrar hoy (0–100): por debajo, no se contacta (p. ej. franquicias). */
  minResponseScore: number
  /** Correo saliente (Hostinger). */
  smtpHost: string
  smtpPort: number
  smtpUser: string
  smtpPassword: string
  senderName: string
  /** Correo entrante (mismo buzón y contraseña que el SMTP). */
  imapHost: string
  imapPort: number
  /** Día (YYYY-MM-DD, Colombia) del primer correo real: desde ahí cuentan las semanas de calentamiento. */
  warmupStartDate: string | null
}

const DEFAULTS: Settings = {
  crmApiUrl: '',
  crmBotEmail: '',
  crmBotPassword: '',
  groqKeyA: '',
  groqKeyB: '',
  groqKeyC: '',
  braveApiKey: '',
  ollamaUrl: 'http://127.0.0.1:11434',
  dryRun: true,
  emailWarmupSchedule: [10, 20, 35, 50],
  assistedDailyLimit: 20,
  responseWeight: 60,
  minResponseScore: 40,
  smtpHost: 'smtp.hostinger.com',
  smtpPort: 465,
  smtpUser: '',
  smtpPassword: '',
  senderName: 'Equipo Prismond',
  imapHost: 'imap.hostinger.com',
  imapPort: 993,
  warmupStartDate: null,
}

const storedSchema = z.object({
  crmApiUrl: z.string(),
  crmBotEmail: z.string(),
  crmBotPassword: z.string(),
  groqKeyA: z.string(),
  groqKeyB: z.string(),
  groqKeyC: z.string(),
  braveApiKey: z.string(),
  ollamaUrl: z.string(),
  dryRun: z.boolean(),
  emailWarmupSchedule: z.array(z.number().int().min(0)).length(4),
  assistedDailyLimit: z.number().int().min(0),
  responseWeight: z.number().int().min(0).max(100),
  minResponseScore: z.number().int().min(0).max(100),
  smtpHost: z.string(),
  smtpPort: z.number().int(),
  smtpUser: z.string(),
  smtpPassword: z.string(),
  senderName: z.string(),
  imapHost: z.string(),
  imapPort: z.number().int(),
  warmupStartDate: z.string().nullable(),
}).partial()

export const DATA_DIR = fileURLToPath(new URL('../../../data/', import.meta.url))
const SETTINGS_FILE = `${DATA_DIR}settings.json`

let cache: Settings | null = null
const listeners = new Set<(previous: Settings, next: Settings) => void>()

export async function getSettings(): Promise<Settings> {
  if (cache) return cache
  cache = { ...DEFAULTS, ...(await readStored()) }
  return cache
}

async function readStored(): Promise<Partial<Settings>> {
  let text: string
  try {
    text = await readFile(SETTINGS_FILE, 'utf8')
  } catch {
    return {}
  }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    json = null
  }
  const parsed = storedSchema.safeParse(json)
  if (!parsed.success) {
    console.warn('data/settings.json tiene un formato inválido; se usan los valores por defecto.')
    return {}
  }
  return parsed.data
}

export async function updateSettings(changes: Partial<Settings>): Promise<Settings> {
  const previous = await getSettings()
  const next: Settings = { ...previous, ...changes }
  await mkdir(DATA_DIR, { recursive: true })
  // Escribir a un temporal y renombrar evita dejar el archivo a medias si algo falla.
  const temporary = `${SETTINGS_FILE}.tmp`
  await writeFile(temporary, JSON.stringify(next, null, 2), 'utf8')
  await rename(temporary, SETTINGS_FILE)
  cache = next
  for (const listener of listeners) listener(previous, next)
  return next
}

export function onSettingsChange(listener: (previous: Settings, next: Settings) => void): void {
  listeners.add(listener)
}
