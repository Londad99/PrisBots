import { useSyncExternalStore } from 'react'
import { api, isConnectionError, type ApiError } from '@/lib/api'
import type { ManualReplyInput } from '@/features/replies/repliesApi'

/**
 * Modo sin conexión de la operadora. Si el PC de PrisBots se suspende, ella sigue con lo que ya
 * tenía cargado: lo que marca («Ya lo envié», una respuesta) queda en una fila guardada en su
 * navegador y se sube solo cuando PrisBots vuelve. La pestaña no se puede recargar mientras tanto:
 * la página la sirve el mismo PC.
 */

/** Cuánto esperar al servidor antes de darlo por apagado. */
export const OPERATOR_TIMEOUT_MS = 12_000

export type QueuedChange =
  | { key: string; kind: 'sent'; draftId: number; business: string; at: string }
  | { key: string; kind: 'reply'; draftId: number; business: string; at: string; reply: Omit<ManualReplyInput, 'draftId'> }

interface OfflineState {
  /** La última vez que se le pidió algo a PrisBots, no contestó. */
  offline: boolean
  queue: QueuedChange[]
  /** Cambios que PrisBots rechazó al subirlos (ya no estaban en su lista, por ejemplo). */
  rejected: string[]
  syncing: boolean
}

const STORAGE_KEY = 'prisbots:operadora:cambios'

function loadQueue(): QueuedChange[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(saved) ? (saved as QueuedChange[]) : []
  } catch {
    return []
  }
}

let state: OfflineState = { offline: false, queue: loadQueue(), rejected: [], syncing: false }
const listeners = new Set<() => void>()

function update(changes: Partial<OfflineState>): void {
  state = { ...state, ...changes }
  if (changes.queue) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(changes.queue))
    } catch {
      // Sin almacenamiento: la fila vive solo en memoria mientras la pestaña esté abierta.
    }
  }
  for (const listener of listeners) listener()
}

export function useOfflineState(): OfflineState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

/** Anota si PrisBots contestó: lo usan las consultas de la operadora. */
export async function trackConnection<T>(call: Promise<T>): Promise<T> {
  try {
    const result = await call
    if (state.offline) update({ offline: false })
    return result
  } catch (error) {
    if (isConnectionError(error)) update({ offline: true })
    throw error
  }
}

type NewChange = { kind: 'sent'; draftId: number; business: string } | { kind: 'reply'; draftId: number; business: string; reply: Omit<ManualReplyInput, 'draftId'> }

export function enqueue(change: NewChange): void {
  const at = new Date().toISOString()
  update({ offline: true, queue: [...state.queue, { ...change, key: `${change.kind}-${change.draftId}-${at}`, at }] })
}

function send(change: QueuedChange): Promise<unknown> {
  const options = { timeoutMs: OPERATOR_TIMEOUT_MS }
  return change.kind === 'sent'
    ? api.post(`/operator/drafts/${change.draftId}/sent`, undefined, options)
    : api.post(`/operator/drafts/${change.draftId}/reply`, change.reply, options)
}

/** Sube la fila en orden. Se detiene si PrisBots sigue sin contestar. Devuelve cuántos subió. */
export async function flushQueue(): Promise<number> {
  if (state.syncing || state.queue.length === 0) return 0
  update({ syncing: true })
  let uploaded = 0
  let unreachable = false
  try {
    // `update` reemplaza la fila por una nueva: se recorre la de este momento.
    for (const change of state.queue) {
      try {
        await send(change)
        uploaded++
      } catch (error) {
        if (isConnectionError(error)) {
          unreachable = true
          break
        }
        update({ rejected: [...state.rejected, `${change.business}: ${(error as ApiError).message}`] })
      }
      update({ queue: state.queue.filter((item) => item.key !== change.key) })
    }
    update({ offline: unreachable })
  } finally {
    update({ syncing: false })
  }
  return uploaded
}

export function clearRejected(): void {
  update({ rejected: [] })
}
