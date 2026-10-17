import { createHash } from 'node:crypto'
import { analyzeResponse, analyzeValue } from '../agents/analysts.js'
import { getLeadState, listLeadStates, logLeadEvent, saveLeadState, type LeadState } from '../db/leadState.js'
import { toMarkdownDossier } from '../format/markdownDossier.js'
import type { Dossier } from '../intake/dossier.js'
import { runReceptor } from '../intake/receptor.js'
import { BackgroundJob } from '../jobs/backgroundJob.js'
import { loadPackages } from '../packages/packages.js'
import { getSettings } from '../settings/settingsStore.js'
import { chooseChannel, emailQuotaForWeek, needsScoring, priorityScore, selectForToday, type DailyQuotas } from './rules.js'

/**
 * Etapa 2 (DISENO.md, sección 7): elige el canal de cada negocio, lo puntúan los dos
 * analistas y el priorizador decide quiénes entran hoy según los cupos.
 */
export const prioritizationJob = new BackgroundJob()

/** Hasta la fase 3 no hay envíos reales: el calentamiento sigue en la semana 1. */
const CURRENT_WARMUP_WEEK = 0

export async function currentQuotas(): Promise<DailyQuotas> {
  const settings = await getSettings()
  return {
    email: emailQuotaForWeek(settings.emailWarmupSchedule, CURRENT_WARMUP_WEEK),
    assisted: settings.assistedDailyLimit,
  }
}

export function startPrioritization(options: { forceRescore: boolean }): boolean {
  return prioritizationJob.start(async (progress) => {
    const [entries, packages, settings] = await Promise.all([runReceptor(), loadPackages(), getSettings()])
    // Los excluidos no se contactan; los "sin correo" sí, por el canal asistido.
    const candidates = entries.filter((entry) => entry.classification.lane !== 'EXCLUIDO').map((entry) => entry.dossier)
    progress.setTotal(candidates.length)

    for (const dossier of candidates) {
      progress.setCurrent(dossier.businessName)
      try {
        await scoreLead(dossier, packages, settings.responseWeight, options.forceRescore)
        progress.step(true)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Error inesperado'
        logLeadEvent(dossier.id, 'priorizador', 'ERROR', { message })
        progress.step(false)
        // Si Groq no responde, los siguientes también fallarían.
        if (message.includes('Groq')) {
          progress.fail(`${dossier.businessName}: ${message}`)
          break
        }
      }
    }
    applyTodaySelection(await currentQuotas(), new Set(candidates.map((dossier) => dossier.id)))
  })
}

async function scoreLead(
  dossier: Dossier,
  packages: Awaited<ReturnType<typeof loadPackages>>,
  responseWeight: number,
  forceRescore: boolean,
): Promise<void> {
  const channel = chooseChannel(dossier)
  const markdown = toMarkdownDossier(dossier)
  const dossierHash = createHash('sha256').update(`${channel}\n${markdown}`).digest('hex').slice(0, 16)
  const previous = getLeadState(dossier.id)
  const now = new Date()
  const base = { leadId: dossier.id, businessName: dossier.businessName, channel, dossierHash, updatedAt: now.toISOString() }

  if (channel === 'NONE') {
    saveLeadState({ ...emptyScores(), ...base, stage: 'SIN_CANAL' })
    return
  }
  if (!forceRescore && previous && !needsScoring(previous, dossierHash, now)) {
    // Mismas puntuaciones; la prioridad se recalcula por si cambió el peso.
    const priority = priorityScore(previous.valueScore ?? 0, previous.responseScore ?? 0, responseWeight)
    saveLeadState({ ...previous, ...base, priorityScore: priority })
    return
  }

  const [value, response] = await Promise.all([analyzeValue(markdown, packages), analyzeResponse(markdown, channel)])
  const state: LeadState = {
    ...base,
    stage: 'PUNTUADO',
    valueScore: value.score,
    valueReason: value.reason,
    likelyPackage: value.likelyPackage,
    responseScore: response.score,
    responseReason: response.reason,
    priorityScore: priorityScore(value.score, response.score, responseWeight),
    scoredAt: now.toISOString(),
  }
  saveLeadState(state)
  logLeadEvent(dossier.id, 'priorizador', 'PUNTUADO', {
    canal: channel, valor: value.score, respuesta: response.score, prioridad: state.priorityScore, paquete: value.likelyPackage,
  })
}

function emptyScores() {
  return {
    valueScore: null, valueReason: null, likelyPackage: null, responseScore: null, responseReason: null,
    priorityScore: null, scoredAt: null,
  }
}

/** Solo se reparte entre los que siguen en la cola del CRM; los demás conservan su etapa. */
function applyTodaySelection(quotas: DailyQuotas, inQueue: Set<number>): void {
  const states = listLeadStates().filter((state) => inQueue.has(state.leadId) && state.stage !== 'SIN_CANAL')
  const selection = selectForToday(states, quotas)
  const now = new Date().toISOString()
  for (const state of states) {
    const stage = selection.get(state.leadId)
    if (stage && stage !== state.stage) saveLeadState({ ...state, stage, updatedAt: now })
  }
}
