import { createHash } from 'node:crypto'
import { analyzeResponse, analyzeValue, type ValueScore } from '../agents/analysts.js'
import { getLeadState, listLeadStates, logLeadEvent, saveLeadState, type LeadState } from '../db/leadState.js'
import { toMarkdownDossier } from '../format/markdownDossier.js'
import type { Dossier } from '../intake/dossier.js'
import { runReceptor } from '../intake/receptor.js'
import { BackgroundJob } from '../jobs/backgroundJob.js'
import { loadPackages, loadTestingNiches, nicheFor } from '../packages/packages.js'
import { getSettings } from '../settings/settingsStore.js'
import { listDrafts } from '../db/drafts.js'
import {
  chooseChannel,
  emailQuotaForWeek,
  LOCKED_STAGES,
  needsScoring,
  priorityScore,
  remainingNicheQuotas,
  remainingQuotas,
  selectForToday,
  type DailyQuotas,
} from './rules.js'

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

/** Cupo que queda hoy: lo enviado hoy (hora de Colombia) y lo que ya espera en la bandeja también cuenta. */
export async function availableQuotas(): Promise<DailyQuotas> {
  // Los mensajes de un nicho de Labs gastan su propio cupo, no el general.
  const nicheIds = new Set((await loadTestingNiches()).map((pack) => pack.id))
  return remainingQuotas(await currentQuotas(), usedToday().filter((draft) => !nicheIds.has(draft.packageId ?? '')))
}

/** Lo que queda hoy a cada nicho de Labs en prueba. */
export async function availableNicheQuotas(): Promise<Record<string, number>> {
  const niches = (await loadTestingNiches()).map((pack) => ({ id: pack.id, dailyQuota: pack.niche.dailyQuota }))
  return remainingNicheQuotas(niches, usedToday())
}

function usedToday() {
  const todayStart = colombiaDayStartIso()
  return [
    ...listDrafts(['ENVIADO']).filter((draft) => (draft.sentAt ?? '') >= todayStart),
    ...listDrafts(['EN_CURSO', 'APROBADO', 'PROGRAMADO']),
  ]
}

/** Medianoche de hoy en Colombia (UTC−5, sin horario de verano), en ISO UTC. */
function colombiaDayStartIso(now = new Date()): string {
  const bogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(now)
  return new Date(`${bogota}T05:00:00.000Z`).toISOString()
}

export function startPrioritization(options: { forceRescore: boolean }): boolean {
  return prioritizationJob.start(async (progress) => {
    const [entries, packages, settings, niches] = await Promise.all([runReceptor(), loadPackages(), getSettings(), loadTestingNiches()])
    // Los excluidos no se contactan; los "sin correo" sí, por el canal asistido.
    const candidates = entries.filter((entry) => entry.classification.lane !== 'EXCLUIDO').map((entry) => entry.dossier)
    progress.setTotal(candidates.length)

    for (const dossier of candidates) {
      progress.setCurrent(dossier.businessName)
      const current = getLeadState(dossier.id)
      if (current && LOCKED_STAGES.has(current.stage)) {
        progress.step(true)
        continue
      }
      try {
        await scoreLead(dossier, packages, settings.responseWeight, options.forceRescore, nicheFor(dossier.category, niches)?.id ?? null)
        progress.step(true)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Error inesperado'
        logLeadEvent(dossier.id, 'priorizador', 'ERROR', { message })
        progress.step(false)
        // Si Groq no responde, los siguientes también fallarían.
        if (/cupo agotado|No se pudo conectar|Falta la key/.test(message)) {
          progress.fail(`${dossier.businessName}: ${message}`)
          break
        }
      }
    }
    applyTodaySelection(await availableQuotas(), await availableNicheQuotas(), new Set(candidates.map((dossier) => dossier.id)), settings.minResponseScore)
  })
}

async function scoreLead(
  dossier: Dossier,
  packages: Awaited<ReturnType<typeof loadPackages>>,
  responseWeight: number,
  forceRescore: boolean,
  /** Nicho de Labs en prueba al que pertenece por su categoría: es su paquete, diga lo que diga el analista. */
  nicheId: string | null,
): Promise<void> {
  const channel = chooseChannel(dossier)
  const markdown = toMarkdownDossier(dossier)
  // «ficha:canal»: el valor del negocio depende solo de la ficha; la respuesta, también del canal.
  const contentHash = createHash('sha256').update(markdown).digest('hex').slice(0, 16)
  const dossierHash = `${contentHash}:${channel}`
  const stored = getLeadState(dossier.id)
  // Las puntuadas antes del 2026-10-25 guardan el hash viejo (canal + ficha juntos): si coincide, es lo mismo.
  const legacyHash = createHash('sha256').update(`${channel}\n${markdown}`).digest('hex').slice(0, 16)
  const previous = stored?.dossierHash === legacyHash ? { ...stored, dossierHash } : stored
  const now = new Date()
  const base = {
    leadId: dossier.id, businessName: dossier.businessName, channel, dossierHash, updatedAt: now.toISOString(),
    ...(nicheId !== null && { likelyPackage: nicheId }),
  }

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

  const keptValue = !forceRescore && previous ? valueIfOnlyChannelChanged(previous, contentHash, now) : null
  const [value, response] = await Promise.all([keptValue ?? analyzeValue(markdown, packages), analyzeResponse(markdown, channel)])
  const state: LeadState = {
    ...base,
    // Un aplazado sigue marcado como tal: así espera al final de la cola.
    stage: previous?.stage === 'APLAZADO' ? 'APLAZADO' : 'PUNTUADO',
    valueScore: value.score,
    valueReason: value.reason,
    likelyPackage: nicheId ?? value.likelyPackage,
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

/** Si la ficha es la misma y solo cambió el canal, el valor no se vuelve a pedir a Groq. */
function valueIfOnlyChannelChanged(previous: LeadState, contentHash: string, now: Date): ValueScore | null {
  if (previous.valueScore === null || !previous.dossierHash.startsWith(`${contentHash}:`)) return null
  if (needsScoring(previous, previous.dossierHash, now)) return null
  return { score: previous.valueScore, reason: previous.valueReason ?? '', likelyPackage: previous.likelyPackage }
}

function emptyScores() {
  return {
    valueScore: null, valueReason: null, likelyPackage: null, responseScore: null, responseReason: null,
    priorityScore: null, scoredAt: null,
  }
}

/** Solo se reparte entre los que siguen en la cola del CRM; los demás conservan su etapa. */
function applyTodaySelection(quotas: DailyQuotas, nicheQuotas: Record<string, number>, inQueue: Set<number>, minResponseScore: number): void {
  const states = listLeadStates().filter((state) => inQueue.has(state.leadId) && state.stage !== 'SIN_CANAL')
  const selection = selectForToday(states, quotas, minResponseScore, nicheQuotas)
  const now = new Date().toISOString()
  for (const state of states) {
    const stage = selection.get(state.leadId)
    const staysPostponed = state.stage === 'APLAZADO' && stage === 'EN_ESPERA'
    if (stage && stage !== state.stage && !staysPostponed) saveLeadState({ ...state, stage, updatedAt: now })
  }
}
