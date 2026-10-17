import { saveFoundEmail } from '../crm/leadWriter.js'
import type { Dossier } from '../intake/dossier.js'
import { runReceptor } from '../intake/receptor.js'
import { BackgroundJob } from '../jobs/backgroundJob.js'
import { findContact } from './contactFinder.js'
import { getRecord, saveRecord, type FinderRecord } from './finderStore.js'

/** Buscador de contacto en segundo plano: recorre el carril "Sin correo" uno a uno (Brave admite 1 consulta por segundo). */
export const finderJob = new BackgroundJob()

export interface StartOptions {
  /** true = vuelve a buscar también los que ya se buscaron sin éxito. */
  retryNotFound: boolean
}

export function startFinderJob(options: StartOptions): boolean {
  return finderJob.start(async (progress) => {
    const entries = await runReceptor()
    const pending: Dossier[] = []
    for (const { dossier, classification } of entries) {
      if (classification.lane !== 'SIN_CORREO') continue
      const previous = await getRecord(dossier.id)
      const alreadyDone = previous?.status === 'FOUND' || (previous?.status === 'NOT_FOUND' && !options.retryNotFound)
      if (!alreadyDone) pending.push(dossier)
    }
    progress.setTotal(pending.length)

    for (const dossier of pending) {
      progress.setCurrent(dossier.businessName)
      const record = await searchOne(dossier)
      await saveRecord(record)
      progress.step(record.status === 'FOUND')
      // Sin cupo de Brave no tiene sentido seguir: el resto quedaría en error.
      if (record.status === 'ERROR' && record.reason.includes('cupo')) {
        progress.fail(record.reason)
        return
      }
    }
  })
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
    return {
      ...base, status: 'ERROR', email: null, confidence: null, sourceUrl: null,
      reason: error instanceof Error ? error.message : 'Error inesperado',
      candidatesSeen: 0, searchesUsed: 0, crm: null,
    }
  }
}
