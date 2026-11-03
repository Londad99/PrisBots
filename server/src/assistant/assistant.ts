import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { env } from '../config/env.js'
import { loadQuickReplies, type QuickReply } from '../content/content.js'
import { getDraft } from '../db/drafts.js'
import { loadPackages, packagesForPrompt } from '../packages/packages.js'

/**
 * Asistente de la operadora: su propio OpenCode (`opencode serve` en su PC, escuchando en su IP de
 * Tailscale). PrisBots le habla de servidor a servidor, porque el navegador no deja que una página
 * abierta por http llame a programas locales. Va sin herramientas: solo lee lo que le mandamos.
 */

const INSTRUCTIONS_FILE = fileURLToPath(new URL('../../../contenido/asistente-ana.md', import.meta.url))
/** Un modelo puede tardar: más que esto y se le avisa que lo intente de nuevo. */
const REPLY_TIMEOUT_MS = 120_000
const HEALTH_TIMEOUT_MS = 4_000

/**
 * Herramientas apagadas en cada mensaje: el asistente no lee, no escribe, no corre comandos ni
 * navega en el PC de la operadora. `*` las cubre todas; las nombradas, por si una versión no lo entiende.
 */
const NO_TOOLS: Record<string, boolean> = Object.fromEntries(
  ['*', 'bash', 'edit', 'write', 'patch', 'apply_patch', 'read', 'glob', 'grep', 'list', 'task', 'todowrite', 'todoread', 'webfetch', 'websearch', 'lsp', 'skill', 'question'].map((tool) => [tool, false]),
)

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

export async function assistantStatus(base: string): Promise<{ ready: boolean; version: string | null }> {
  try {
    const response = await fetch(`${base}/global/health`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) })
    const body = (await response.json().catch(() => null)) as { healthy?: boolean; version?: string } | null
    return { ready: response.ok && body?.healthy === true, version: body?.version ?? null }
  } catch {
    return { ready: false, version: null }
  }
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
  return `Negocio: ${draft.business}. Esto le enviamos por ${channel}:\n«${draft.body}»\n\n`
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

/**
 * Espera a que la conversación termine y devuelve el texto de la última respuesta. Si OpenCode está
 * reintentando (sin cupo del modelo, por ejemplo), se corta y se dice por qué en vez de esperar.
 */
async function waitForReply(base: string, sessionId: string, previousId: string | null): Promise<string> {
  const session = encodeURIComponent(sessionId)
  const deadline = Date.now() + REPLY_TIMEOUT_MS
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    const status = (await call<Record<string, SessionStatus>>(base, 'GET', '/session/status'))[sessionId]
    if (status?.type === 'retry') {
      await call(base, 'POST', `/session/${session}/abort`).catch(() => null)
      throw new AssistantError(`Tu OpenCode no pudo responder: ${status.action?.title ?? status.message}. ${status.action?.message ?? ''}`.trim())
    }
    if (status && status.type !== 'idle') continue
    const messages = await call<SessionMessage[]>(base, 'GET', `/session/${session}/message?limit=1`)
    const last = messages.at(-1)
    // Recién enviado, la conversación puede verse quieta un instante con la respuesta anterior.
    if (last?.info.role !== 'assistant' || last.info.id === previousId) continue
    const reply = last.parts.filter((part) => part.type === 'text' && part.text).map((part) => part.text).join('\n').trim()
    if (reply) return reply
    throw new AssistantError(last.info.error?.data?.message ?? 'El asistente no devolvió texto. Inténtalo de nuevo.')
  }
  await call(base, 'POST', `/session/${session}/abort`).catch(() => null)
  throw new AssistantError('El asistente tardó demasiado en responder. Inténtalo de nuevo.')
}

/** Un mensaje al asistente, en la conversación `sessionId` (o una nueva). */
export async function askAssistant(base: string, input: { sessionId: string | null; text: string; draftId: number | null }): Promise<{ sessionId: string; reply: string }> {
  const sessionId = input.sessionId ?? (await call<{ id: string }>(base, 'POST', '/session', { title: 'Asistente de PrisBots' })).id
  const previousId = input.sessionId ? ((await call<SessionMessage[]>(base, 'GET', `/session/${encodeURIComponent(sessionId)}/message?limit=1`)).at(-1)?.info.id ?? null) : null
  await call(base, 'POST', `/session/${encodeURIComponent(sessionId)}/prompt_async`, {
    system: await systemPrompt(),
    tools: NO_TOOLS,
    parts: [{ type: 'text', text: `${chatContext(input.draftId)}${input.text}` }],
  })
  return { sessionId, reply: await waitForReply(base, sessionId, previousId) }
}
