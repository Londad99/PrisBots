import { crm, CrmError } from '../crm/crmClient.js'
import type { CrmUser } from '../crm/types.js'
import { verifySmtp } from '../mail/smtp.js'
import { braveSearch } from '../search/braveSearch.js'
import type { Settings } from '../settings/settingsStore.js'

/** Comprobaciones de las conexiones externas, para la pantalla de estado. */

const CHECK_TIMEOUT_MS = 10_000
const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models'

export type CheckState = 'ok' | 'missing' | 'error'

export interface CheckResult {
  state: CheckState
  detail: string
}

export interface CrmCheck extends CheckResult {
  user: Pick<CrmUser, 'name' | 'email' | 'role'> | null
  /** El bot necesita ser ADMIN para mover negocios más allá de "Listo para contactar". */
  roleOk: boolean
}

export async function checkCrm(settings: Settings): Promise<CrmCheck> {
  if (!settings.crmApiUrl || !settings.crmBotEmail || !settings.crmBotPassword) {
    return { state: 'missing', detail: 'Falta la URL, el correo o la contraseña del bot.', user: null, roleOk: false }
  }
  try {
    const user = await crm.me()
    return {
      state: 'ok',
      detail: `Sesión iniciada como ${user.name} (${user.email}).`,
      user: { name: user.name, email: user.email, role: user.role },
      roleOk: user.role === 'ADMIN',
    }
  } catch (error) {
    const detail = error instanceof CrmError ? error.message : 'Error inesperado al consultar el CRM.'
    return { state: 'error', detail, user: null, roleOk: false }
  }
}

/** Lista los modelos de Groq: no consume tokens y confirma que la key es válida. */
export async function checkGroqKey(key: string): Promise<CheckResult> {
  if (!key) return { state: 'missing', detail: 'Sin configurar.' }
  try {
    const response = await fetch(GROQ_MODELS_URL, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    })
    if (response.ok) {
      const body = (await response.json()) as { data?: unknown[] }
      return { state: 'ok', detail: `Válida · ${body.data?.length ?? 0} modelos disponibles.` }
    }
    if (response.status === 401) return { state: 'error', detail: 'Groq rechaza esta key (no es válida o fue revocada).' }
    return { state: 'error', detail: `Groq respondió ${response.status}.` }
  } catch {
    return { state: 'error', detail: 'No se pudo conectar con Groq.' }
  }
}

/** Cada comprobación gasta una consulta del plan de Brave: se recuerda 10 minutos. */
const BRAVE_CHECK_TTL_MS = 10 * 60_000
let braveCheckCache: { key: string; at: number; result: CheckResult } | null = null

export async function checkBraveKey(key: string): Promise<CheckResult> {
  if (!key) return { state: 'missing', detail: 'Sin configurar.' }
  if (braveCheckCache && braveCheckCache.key === key && Date.now() - braveCheckCache.at < BRAVE_CHECK_TTL_MS) {
    return braveCheckCache.result
  }
  let result: CheckResult
  try {
    await braveSearch('Prismond', 1)
    result = { state: 'ok', detail: 'Válida.' }
  } catch (error) {
    result = { state: 'error', detail: error instanceof Error ? error.message : 'Error con Brave Search.' }
  }
  braveCheckCache = { key, at: Date.now(), result }
  return result
}

/** Usuario y contraseña del buzón contra el servidor SMTP, sin enviar nada. */
export async function checkSmtp(settings: Settings): Promise<CheckResult> {
  if (!settings.smtpUser || !settings.smtpPassword) return { state: 'missing', detail: 'Falta el correo o la contraseña del buzón.' }
  try {
    return { state: 'ok', detail: await verifySmtp() }
  } catch (error) {
    return { state: 'error', detail: error instanceof Error ? error.message : 'Error con el servidor de correo.' }
  }
}

export async function checkOllama(baseUrl: string): Promise<CheckResult> {
  try {
    const response = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) })
    if (!response.ok) return { state: 'error', detail: `Ollama respondió ${response.status}.` }
    const body = (await response.json()) as { models?: Array<{ name: string }> }
    const models = body.models ?? []
    if (models.length === 0) return { state: 'error', detail: 'Ollama está abierto, pero no tiene modelos descargados.' }
    return { state: 'ok', detail: `Modelos: ${models.map((model) => model.name).join(', ')}.` }
  } catch {
    return { state: 'error', detail: `Ollama no responde en ${baseUrl}. ¿Está instalado y abierto?` }
  }
}
