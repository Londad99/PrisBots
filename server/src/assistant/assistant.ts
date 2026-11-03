import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { env } from '../config/env.js'
import { loadQuickReplies, type QuickReply } from '../content/content.js'
import { getDraft } from '../db/drafts.js'
import { replyClassesByLead, type ReplyClass } from '../db/inbox.js'
import { loadPackages, packagesForPrompt } from '../packages/packages.js'

/**
 * Asistente de la operadora: su propio OpenCode (`opencode serve` en su PC, escuchando en su IP de
 * Tailscale). PrisBots le habla de servidor a servidor, porque el navegador no deja que una página
 * abierta por http llame a programas locales. Corre en una carpeta vacía cuya configuración le
 * prohíbe comandos, escribir, navegar y salir de esa carpeta: solo responde con lo que le mandamos.
 * No se apagan las herramientas en cada mensaje: así, el servicio gratis de OpenCode rechaza la
 * petición como si fuera «límite de uso».
 */

const INSTRUCTIONS_FILE = fileURLToPath(new URL('../../../contenido/asistente-ana.md', import.meta.url))
/** Un modelo puede tardar: más que esto y se le avisa que lo intente de nuevo. */
const REPLY_TIMEOUT_MS = 120_000
const HEALTH_TIMEOUT_MS = 4_000

/** Lo que va en `opencode.json` de su carpeta: todo prohibido menos mirar esa carpeta (que está vacía). */
export const ASSISTANT_PERMISSIONS = { '*': 'deny', read: 'allow', glob: 'allow', grep: 'allow', list: 'allow', external_directory: 'deny' } as const
const HARMLESS = new Set(['read', 'glob', 'grep', 'list'])

/** Pura: el OpenCode tiene todo prohibido salvo mirar su carpeta. */
export function isLockedDown(permission: unknown): boolean {
  if (typeof permission !== 'object' || permission === null) return false
  const rules = permission as Record<string, unknown>
  if (rules['*'] !== 'deny' || rules.external_directory !== 'deny') return false
  return Object.entries(rules).every(([tool, action]) => action === 'deny' || HARMLESS.has(tool))
}

/** El comando de PowerShell que le muestra la pestaña: carpeta propia, datos propios y permisos cerrados. */
export function setupCommand(host: string, port: number): string {
  const config = JSON.stringify({ $schema: 'https://opencode.ai/config.json', permission: ASSISTANT_PERMISSIONS })
  return [
    'New-Item -ItemType Directory -Force "$HOME\\asistente-prisbots" | Out-Null',
    'Set-Location "$HOME\\asistente-prisbots"',
    `Set-Content opencode.json '${config}'`,
    // Sus datos aparte de los de su app de OpenCode, que puede ser de otra versión.
    '$env:XDG_DATA_HOME = "$HOME\\asistente-prisbots\\datos"',
    `opencode serve --hostname ${host} --port ${port}`,
  ].join('; ')
}

export class AssistantError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AssistantError'
  }
}

/** El OpenCode de quien pide: su propia IP (Tailscale o este equipo). */
export function assistantBase(clientAddress: string): string {
  const host = clientAddress.replace(/^::ffff:/, '')
  return `http://${host.includes(':') ? `[${host}]` : host}:${env.PRISBOTS_ASSISTANT_PORT}`
}

export async function assistantStatus(base: string): Promise<{ ready: boolean; locked: boolean; version: string | null }> {
  try {
    const response = await fetch(`${base}/global/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) })
    const body = (await response.json().catch(() => null)) as { healthy?: boolean; version?: string } | null
    const healthy = response.ok && body?.healthy === true
    const locked = healthy && (await lockedDown(base))
    return { ready: healthy && locked, locked, version: body?.version ?? null }
  } catch {
    return { ready: false, locked: false, version: null }
  }
}

async function lockedDown(base: string): Promise<boolean> {
  const response = await fetch(`${base}/config`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) }).catch(() => null)
  const config = (await response?.json().catch(() => null)) as { permission?: unknown } | null
  return isLockedDown(config?.permission)
}

function quickRepliesForPrompt(replies: QuickReply[]): string {
  return replies.map((item) => `### ${item.title}\nRegístrala como: ${item.registerAs ?? '—'}\nTexto: ${item.reply}${item.note ? `\nNota: ${item.note}` : ''}`).join('\n\n')
}

/** Las instrucciones (contenido/asistente-ana.md), la guía de respuestas y los paquetes. */
export async function systemPrompt(): Promise<string> {
  const [instructions, replies, packages] = await Promise.all([
    readFile(INSTRUCTIONS_FILE, 'utf8').catch(() => ''),
    loadQuickReplies(),
    loadPackages(),
  ])
  return [instructions.trim(), '## Respuestas rápidas de la guía', quickRepliesForPrompt(replies), '## Paquetes de Prismond', packagesForPrompt(packages)].join('\n\n')
}

/** Lo que le enviamos al negocio que eligió la operadora, para que el asistente tenga el contexto. */
export function chatContext(draftId: number | null): string {
  const draft = draftId === null ? null : getDraft(draftId)
  if (!draft?.body) return ''
  const channel = draft.channel === 'INSTAGRAM' ? 'Instagram' : draft.channel === 'WHATSAPP' ? 'WhatsApp' : 'correo'
  const which = draft.kind === 'RESPUESTA' ? 'la respuesta con la propuesta' : draft.touch === 0 ? 'el primer mensaje' : `el seguimiento ${draft.touch}`
  const sent = draft.sentAt ? ` el ${draft.sentAt.slice(0, 10)}` : ''
  const before = (replyClassesByLead().get(draft.leadId) ?? []).filter((item): item is ReplyClass => item !== null && item !== 'AUTOMATICA')
  const history = before.length > 0 ? `Ya había respondido antes: ${before.map((item) => CLASS_LABELS[item]).join(', ')}.` : 'No había respondido antes.'
  return `Negocio: ${draft.business}. Le enviamos ${which} por ${channel}${sent}:\n«${draft.body}»\n${history}\n\n`
}

/** Las clasificaciones tal como las ve Ana en «Registrar respuesta». */
export const CLASS_LABELS: Record<ReplyClass, string> = {
  INTERESADO: 'Le interesa', PREGUNTA: 'Pregunta', MAS_ADELANTE: 'Más adelante', NO_INTERESADO: 'No le interesa',
  BAJA: 'Pidió la baja', AUTOMATICA: 'Respuesta automática', OTRO: 'Otra cosa',
}

/**
 * Pura: la clasificación que sugirió el asistente, de su línea «Clasificación: …». Null si no la
 * dio, o si dijo que es automática (esa no se registra).
 */
export function suggestedClass(reply: string): ReplyClass | null {
  const line = reply.split('\n').find((text) => /clasificaci[oó]n/i.test(text))
  if (!line) return null
  const value = line.replace(/[*_]/g, '').replace(/^.*clasificaci[oó]n\s*:?/i, '').toLowerCase()
  // «No le interesa» antes que «Le interesa»: la segunda está dentro de la primera.
  const order: ReplyClass[] = ['NO_INTERESADO', 'INTERESADO', 'PREGUNTA', 'MAS_ADELANTE', 'BAJA', 'OTRO']
  return order.find((item) => value.includes(CLASS_LABELS[item].toLowerCase())) ?? null
}

const REQUEST_TIMEOUT_MS = 12_000
const POLL_MS = 1_500

async function call<T>(base: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    response = method === 'GET'
      ? await fetch(`${base}${path}`, { signal })
      : await fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}), signal })
  } catch {
    throw new AssistantError('No se pudo hablar con tu OpenCode. ¿Está abierto?')
  }
  if (!response.ok) throw new AssistantError(`Tu OpenCode respondió ${response.status}.`)
  return (response.status === 204 ? null : await response.json()) as T
}

type SessionStatus = { type: 'idle' } | { type: 'busy' } | { type: 'retry'; message: string; action?: { title: string; message: string } }

interface SessionMessage {
  info: { id: string; role: string; error?: { data?: { message?: string } } }
  parts: Array<{ type: string; text?: string }>
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** El modelo no tiene cupo (o OpenCode lo está reintentando): se prueba con el siguiente modelo gratis. */
export class ModelLimitError extends AssistantError {}

/**
 * Espera a que la conversación termine y devuelve el texto de la última respuesta. Si OpenCode está
 * reintentando (sin cupo del modelo, por ejemplo), se corta en vez de esperar.
 */
async function waitForReply(base: string, sessionId: string, previousId: string | null): Promise<string> {
  const session = encodeURIComponent(sessionId)
  const deadline = Date.now() + REPLY_TIMEOUT_MS
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    const status = (await call<Record<string, SessionStatus>>(base, 'GET', '/session/status'))[sessionId]
    if (status?.type === 'retry') {
      await call(base, 'POST', `/session/${session}/abort`).catch(() => null)
      throw new ModelLimitError(`${status.action?.title ?? status.message}. ${status.action?.message ?? ''}`.trim())
    }
    if (status && status.type !== 'idle') continue
    const last = await lastMessage(base, sessionId)
    // Recién enviado, la conversación puede verse quieta un instante con la respuesta anterior.
    if (last?.info.role !== 'assistant' || last.info.id === previousId) continue
    const reply = last.parts.filter((part) => part.type === 'text' && part.text).map((part) => part.text).join('\n').trim()
    if (reply) return reply
    throw new AssistantError(last.info.error?.data?.message ?? 'El asistente no devolvió texto. Inténtalo de nuevo.')
  }
  await call(base, 'POST', `/session/${session}/abort`).catch(() => null)
  throw new AssistantError('El asistente tardó demasiado en responder. Inténtalo de nuevo.')
}

async function lastMessage(base: string, sessionId: string): Promise<SessionMessage | undefined> {
  return (await call<SessionMessage[]>(base, 'GET', `/session/${encodeURIComponent(sessionId)}/message?limit=1`)).at(-1)
}

export interface FreeModel {
  providerID: string
  modelID: string
}

interface ProviderList {
  all: Array<{ id: string; models: Record<string, { id: string; status?: string; cost?: { input: number; output: number } }> }>
  default: Record<string, string>
  connected: string[]
}

/**
 * Los modelos gratis (costo 0) de las cuentas que tiene conectadas, sin los retirados. El que usa por
 * defecto va primero. Función pura sobre lo que responde `GET /provider`.
 */
export function freeModelsFrom(list: ProviderList): FreeModel[] {
  return list.all
    .filter((provider) => list.connected.includes(provider.id))
    .flatMap((provider) =>
      Object.values(provider.models)
        .filter((model) => model.cost?.input === 0 && model.cost.output === 0 && model.status !== 'deprecated')
        .map((model) => ({ providerID: provider.id, modelID: model.id }))
        .sort((a, b) => Number(b.modelID === list.default[provider.id]) - Number(a.modelID === list.default[provider.id])),
    )
}

/** Hasta cuándo no se vuelve a probar un modelo que llegó al límite: el cupo gratis no se repone enseguida. */
const LIMIT_PAUSE_MS = 3 * 60 * 60_000
const exhausted = new Map<string, number>()
const modelKey = (base: string, model: FreeModel) => `${base}|${model.providerID}/${model.modelID}`

/**
 * Un mensaje al asistente, en la conversación `sessionId` (o una nueva). Usa sus modelos gratis en
 * orden: si uno llegó al límite, pasa al siguiente y lo deja quieto unas horas.
 */
export async function askAssistant(
  base: string,
  input: { sessionId: string | null; text: string; draftId: number | null },
  now = Date.now,
): Promise<{ sessionId: string; reply: string; model: string; suggested: ReplyClass | null }> {
  const models = freeModelsFrom(await call<ProviderList>(base, 'GET', '/provider')).filter((model) => (exhausted.get(modelKey(base, model)) ?? 0) <= now())
  if (models.length === 0) throw new AssistantError('Tus modelos gratis de OpenCode llegaron al límite por ahora. Inténtalo más tarde o usa «Qué responder».')
  const sessionId = input.sessionId ?? (await call<{ id: string }>(base, 'POST', '/session', { title: 'Asistente de PrisBots' })).id
  if (!(await lockedDown(base))) throw new AssistantError('Tu OpenCode no está abierto con los permisos del asistente. Ciérralo y vuelve a pegar el comando de esta pestaña.')
  const body = { system: await systemPrompt(), parts: [{ type: 'text', text: `${chatContext(input.draftId)}${input.text}` }] }
  for (const model of models) {
    const previousId = (await lastMessage(base, sessionId))?.info.id ?? null
    await call(base, 'POST', `/session/${encodeURIComponent(sessionId)}/prompt_async`, { ...body, model })
    try {
      const reply = await waitForReply(base, sessionId, previousId)
      return { sessionId, reply, model: model.modelID, suggested: suggestedClass(reply) }
    } catch (error) {
      if (!(error instanceof ModelLimitError)) throw error
      exhausted.set(modelKey(base, model), now() + LIMIT_PAUSE_MS)
    }
  }
  throw new AssistantError('Tus modelos gratis de OpenCode llegaron al límite por ahora. Inténtalo más tarde o usa «Qué responder».')
}
