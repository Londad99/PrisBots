import { saveFoundEmail } from '../crm/leadWriter.js'
import type { Dossier } from '../intake/dossier.js'
import { runReceptor } from '../intake/receptor.js'
import { BraveSearchError } from '../search/braveSearch.js'
import { findContact } from './contactFinder.js'
import { getRecord, saveRecord, type FinderRecord } from './finderStore.js'

/**
 * Trabajo en segundo plano del buscador: recorre el carril "Sin correo" uno a uno
 * (Brave admite 1 consulta por segundo) y la interfaz consulta el progreso.
 */

export interface FinderJobState {
  running: boolean
  total: number
  done: number
  found: number
  current: string | null
  startedAt: string | null
  finishedAt: string | null
  error: string | null
}

const state: FinderJobState = {
  running: false, total: 0, done: 0, found: 0, current: null, startedAt: null, finishedAt: null, error: null,
}

export function getJobState(): FinderJobState {
  return { ...state }
}

export interface StartOptions {
  /** true = vuelve a buscar también los que ya se buscaron sin éxito. */
  retryNotFound: boolean
}

/** Devuelve false si ya hay un trabajo en marcha. */
export function startFinderJob(options: StartOptions): boolean {
  if (state.running) return false
  Object.assign(state, {
    running: true, total: 0, done: 0, found: 0, current: 'Leyendo el CRM…',
    startedAt: new Date().toISOString(), finishedAt: null, error: null,
  })
  void run(options)
    .catch((error: unknown) => {
      state.error = error instanceof Error ? error.message : 'Error inesperado'
    })
    .finally(() => {
      Object.assign(state, { running: false, current: null, finishedAt: new Date().toISOString() })
    })
  return true
}

async function run(options: StartOptions): Promise<void> {
  const entries = await runReceptor()
  const pending: Dossier[] = []
  for (const { dossier, classification } of entries) {
    if (classification.lane !== 'SIN_CORREO') continue
    const previous = await getRecord(dossier.id)
    const alreadyDone = previous?.status === 'FOUND' || (previous?.status === 'NOT_FOUND' && !options.retryNotFound)
    if (!alreadyDone) pending.push(dossier)
  }
  state.total = pending.length

  for (const dossier of pending) {
    state.current = dossier.businessName
    const record = await searchOne(dossier)
    await saveRecord(record)
    state.done++
    if (record.status === 'FOUND') state.found++
    // Sin cupo de Brave no tiene sentido seguir: el resto quedaría en error.
    if (record.status === 'ERROR' && record.reason.includes('cupo')) {
      state.error = record.reason
      return
    }
  }
}

async function searchOne(dossier: Dossier): Promise<FinderRecord> {
  const base = { leadId: dossier.id, businessName: dossier.businessName, searchedAt: new Date().toISOString() }
  try {
    const outcome = await findContact(dossier)
    let crmResult: FinderRecord['crm'] = null
    if (outcome.status === 'FOUND' && outcome.email) {
      const note = [
        `Correo: ${outcome.email}`,
        `Fuente: ${outcome.sourceUrl ?? 'sin URL'}`,
        `Confianza: ${outcome.confidence}`,
        `Motivo: ${outcome.reason}`,
      ].join('\n')
      try {
        crmResult = await saveFoundEmail(dossier.id, outcome.email, note)
      } catch (error) {
        crmResult = 'NOT_SAVED'
        outcome.reason += ` (No se pudo guardar en el CRM: ${error instanceof Error ? error.message : 'error'})`
      }
    }
    return { ...base, ...outcome, crm: crmResult }
  } catch (error) {
    const reason = error instanceof BraveSearchError || error instanceof Error ? error.message : 'Error inesperado'
    return {
      ...base, status: 'ERROR', email: null, confidence: null, sourceUrl: null, reason,
      candidatesSeen: 0, searchesUsed: 0, crm: null,
    }
  }
}
