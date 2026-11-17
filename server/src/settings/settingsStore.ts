import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

/**
 * Ajustes de PrisBots, editables desde la interfaz.
 * Se guardan en PrisBots/data/settings.json, que está en .gitignore:
 * todo es local y el servidor solo escucha en 127.0.0.1.
 */

export const SECRET_FIELDS = ['crmBotPassword', 'groqKeyA', 'groqKeyB', 'groqKeyC', 'groqKeyD', 'groqKeyE', 'groqKeyF', 'braveApiKey', 'smtpPassword', 'operatorPin'] as const
export type SecretField = (typeof SECRET_FIELDS)[number]

export interface Settings {
  crmApiUrl: string
  crmBotEmail: string
  crmBotPassword: string
  groqKeyA: string
  groqKeyB: string
  groqKeyC: string
  /** Keys de respaldo (otras cuentas): se usan cuando A, B y C se quedan sin cupo, y en lugar de Ollama si está apagado. */
  groqKeyD: string
  groqKeyE: string
  groqKeyF: string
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
  /** PIN de 4 números con el que entra la operadora por Tailscale. Vacío: no puede entrar. */
  operatorPin: string
  senderName: string
  /** Correo entrante (mismo buzón y contraseña que el SMTP). */
  imapHost: string
  imapPort: number
  /** Día (YYYY-MM-DD, Colombia) del primer correo real: desde ahí cuentan las semanas de calentamiento. */
  warmupStartDate: string | null
  /** Prospección (fase 7): qué se busca en Google Maps y con qué categoría del CRM se importa. */
  prospectTerms: ProspectTerm[]
  /** Barrios o municipios cercanos; además se busca siempre en la ciudad entera. */
  prospectZones: string[]
  prospectCity: string
  prospectRegion: string
  /** Otras ciudades del país, «Ciudad, Departamento»: cada tanda las baraja y las mezcla con la principal. */
  prospectOtherCities: string[]
  /** Qué parte de las búsquedas va a la ciudad principal (0 a 1); el resto, a las otras. */
  prospectHomeShare: number
  /** Negocios nuevos que el bot importa al día, como mucho. */
  prospectDailyImports: number
  /** Si el bot ya tiene esta cantidad de negocios sin investigar, no busca más. */
  prospectBacklogTarget: number
  /** Búsquedas de Google Places por tanda (cada una cuesta cuota; las de caché no). */
  prospectSearchesPerRun: number
  /** Piloto automático: con PrisBots encendido, los agentes trabajan solos cada intervalo. */
  autopilotEnabled: boolean
  autopilotIntervalMinutes: number
}

export interface ProspectTerm {
  /** Lo que se escribe en Google Maps: «panaderías». */
  term: string
  /** Nombre de la categoría del CRM con la que se importa: «Restaurante». */
  category: string
}

/** Barrios y municipios del área de Cúcuta para empezar; se editan en Ajustes. */
const DEFAULT_ZONES = [
  'Centro', 'Los Caobos', 'La Riviera', 'Quinta Oriental', 'Prados del Este', 'La Ceiba', 'Colsag', 'Guaimaral',
  'San Luis', 'Atalaya', 'Motilones', 'Zulima', 'El Contento', 'Lleras', 'Sevilla', 'Bellavista', 'Villa del Rosario',
  'Los Patios',
]

const DEFAULTS: Settings = {
  crmApiUrl: '',
  crmBotEmail: '',
  crmBotPassword: '',
  groqKeyA: '',
  groqKeyB: '',
  groqKeyC: '',
  groqKeyD: '',
  groqKeyE: '',
  groqKeyF: '',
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
  operatorPin: '',
  senderName: 'Equipo Prismond',
  imapHost: 'imap.hostinger.com',
  imapPort: 993,
  warmupStartDate: null,
  prospectTerms: ['cafeterías', 'panaderías', 'restaurantes', 'heladerías', 'comidas rápidas'].map((term) => ({ term, category: 'Restaurante' })),
  prospectZones: DEFAULT_ZONES,
  prospectCity: 'Cúcuta',
  prospectRegion: 'Norte de Santander',
  prospectOtherCities: ['Bogotá, Cundinamarca', 'Medellín, Antioquia', 'Cali, Valle del Cauca', 'Barranquilla, Atlántico', 'Cartagena, Bolívar', 'Bucaramanga, Santander', 'Pereira, Risaralda', 'Manizales, Caldas', 'Armenia, Quindío', 'Ibagué, Tolima', 'Villavicencio, Meta', 'Santa Marta, Magdalena', 'Pasto, Nariño', 'Neiva, Huila', 'Montería, Córdoba', 'Valledupar, Cesar', 'Tunja, Boyacá', 'Popayán, Cauca', 'Sincelejo, Sucre', 'Riohacha, La Guajira', 'Envigado, Antioquia', 'Bello, Antioquia', 'Soacha, Cundinamarca', 'Floridablanca, Santander', 'Palmira, Valle del Cauca', 'Duitama, Boyacá', 'Sogamoso, Boyacá', 'Girardot, Cundinamarca', 'Pamplona, Norte de Santander', 'Ocaña, Norte de Santander'],
  prospectHomeShare: 0.3,
  prospectDailyImports: 30,
  prospectBacklogTarget: 40,
  prospectSearchesPerRun: 4,
  autopilotEnabled: true,
  autopilotIntervalMinutes: 60,
}

const storedSchema = z.object({
  crmApiUrl: z.string(),
  crmBotEmail: z.string(),
  crmBotPassword: z.string(),
  groqKeyA: z.string(),
  groqKeyB: z.string(),
  groqKeyC: z.string(),
  groqKeyD: z.string(),
  groqKeyE: z.string(),
  groqKeyF: z.string(),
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
  operatorPin: z.string(),
  senderName: z.string(),
  imapHost: z.string(),
  imapPort: z.number().int(),
  warmupStartDate: z.string().nullable(),
  prospectTerms: z.array(z.object({ term: z.string(), category: z.string() })),
  prospectZones: z.array(z.string()),
  prospectCity: z.string(),
  prospectRegion: z.string(),
  prospectOtherCities: z.array(z.string()),
  prospectHomeShare: z.number().min(0).max(1),
  prospectDailyImports: z.number().int().min(0),
  prospectBacklogTarget: z.number().int().min(0),
  prospectSearchesPerRun: z.number().int().min(0),
  autopilotEnabled: z.boolean(),
  autopilotIntervalMinutes: z.number().int().min(15),
}).partial()

export const DATA_DIR = fileURLToPath(new URL('../../../data/', import.meta.url))
const SETTINGS_FILE = `${DATA_DIR}settings.json`

let cache: Settings | null = null
const listeners = new Set<(previous: Settings, next: Settings) => void>()

/** Los ajustes ya cargados, sin esperar (null antes de la primera lectura). */
export function settingsSnapshot(): Settings | null {
  return cache
}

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
