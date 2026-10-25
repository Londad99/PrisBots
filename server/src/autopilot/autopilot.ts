import { composeJob, startComposition } from '../composition/composeJob.js'
import { retireStaleDrafts } from '../composition/staleDrafts.js'
import { MODELS } from '../config/models.js'
import { colombiaClock } from '../llm/groq.js'
import { budgetPausedUntil, COST, keyRoles, usageReport, type KeyUsage } from '../llm/dailyBudget.js'
import { exhaustedUntil } from '../llm/groqLimits.js'
import type { BackgroundJob, JobState } from '../jobs/backgroundJob.js'
import { prioritizationJob, startPrioritization } from '../prioritization/prioritizationJob.js'
import { investigateJob, startInvestigation } from '../prospecting/investigateJob.js'
import { prospectJob, startProspecting } from '../prospecting/prospectJob.js'
import { colombiaTime } from '../sending/rules.js'
import { getSettings } from '../settings/settingsStore.js'

/**
 * Piloto automático: con PrisBots encendido, los agentes trabajan solos. Cada vuelta investiga
 * lo pendiente, busca negocios nuevos si hace falta, prioriza y redacta los mensajes del día.
 * Tú solo entras a «Para enviar». Los cupos de cada etapa siguen mandando.
 */

/** Horario de Colombia en que trabaja (de 7:00 a 21:00). */
export const WORK_HOURS = { from: 7, to: 21 }
const FIRST_RUN_DELAY_MS = 2 * 60_000
const TICK_MS = 60_000
const POLL_MS = 3_000
/** Si el CRM no respondió en una vuelta, se vuelve a intentar a los 10 minutos, sin esperar la hora. */
const CRM_RETRY_MS = 10 * 60_000
/** Negocios por tanda de investigación dentro de una vuelta. */
const INVESTIGATE_BATCH = 20

export interface StepLog {
  step: string
  summary: string
  ok: boolean
}

export interface CycleLog {
  startedAt: string
  finishedAt: string | null
  steps: StepLog[]
}

export interface AutopilotState {
  enabled: boolean
  intervalMinutes: number
  running: boolean
  current: string | null
  nextRunAt: string | null
  /** Hasta cuándo Groq no tiene cupo del día en ninguna key del modelo principal, o null. */
  groqPausedUntil: string | null
  /** Lo gastado por cada key de Groq en las últimas 24 h. */
  groqUsage: KeyUsage[]
  lastCycle: CycleLog | null
}

const state: {
  running: boolean
  current: string | null
  lastRunAt: number | null
  startedAt: number
  lastCycle: CycleLog | null
  /** Una vuelta saltó pasos por falta de cupo de Groq: se retoma apenas vuelva, sin esperar la hora. */
  waitingForGroq: boolean
  /** Una vuelta falló porque el CRM no respondió: se reintenta pronto. */
  crmUnreachable: boolean
} = { running: false, current: null, lastRunAt: null, startedAt: Date.now(), lastCycle: null, waitingForGroq: false, crmUnreachable: false }
let timer: NodeJS.Timeout | null = null

export function withinWorkHours(now: Date): boolean {
  const { hour } = colombiaTime(now)
  return hour >= WORK_HOURS.from && hour < WORK_HOURS.to
}

/** Cuándo toca la próxima vuelta: 2 minutos después de encender, y luego cada intervalo. */
export function nextRunAt(lastRunAt: number | null, startedAt: number, intervalMinutes: number): number {
  return lastRunAt === null ? startedAt + FIRST_RUN_DELAY_MS : lastRunAt + intervalMinutes * 60_000
}

/** La próxima vuelta, adelantada si la anterior no alcanzó el CRM. */
function upcomingRun(intervalMinutes: number): number {
  const scheduled = nextRunAt(state.lastRunAt, state.startedAt, intervalMinutes)
  return state.crmUnreachable && state.lastRunAt !== null ? Math.min(scheduled, state.lastRunAt + CRM_RETRY_MS) : scheduled
}

export function shouldRun(now: Date, input: { enabled: boolean; running: boolean; lastRunAt: number | null; startedAt: number; intervalMinutes: number }): boolean {
  return input.enabled && !input.running && withinWorkHours(now) && now.getTime() >= nextRunAt(input.lastRunAt, input.startedAt, input.intervalMinutes)
}

export async function autopilotState(): Promise<AutopilotState> {
  const settings = await getSettings()
  return {
    enabled: settings.autopilotEnabled,
    intervalMinutes: settings.autopilotIntervalMinutes,
    running: state.running,
    current: state.current,
    nextRunAt: settings.autopilotEnabled ? new Date(upcomingRun(settings.autopilotIntervalMinutes)).toISOString() : null,
    groqPausedUntil: groqPausedUntil() === null ? null : new Date(groqPausedUntil() ?? 0).toISOString(),
    groqUsage: usageReport(),
    lastCycle: state.lastCycle,
  }
}

/** Una vuelta completa. Devuelve false si ya había una en marcha. */
export function runCycle(): boolean {
  if (state.running) return false
  state.running = true
  state.lastRunAt = Date.now()
  state.waitingForGroq = false
  state.crmUnreachable = false
  const cycle: CycleLog = { startedAt: new Date().toISOString(), finishedAt: null, steps: [] }
  state.lastCycle = cycle
  void (async () => {
    try {
      // Primero se redacta lo que ya está investigado; lo que falta investigar y los negocios nuevos
      // van al final y se redactan en la vuelta siguiente. Así «Para enviar» se llena antes de
      // gastar cupo en investigar. Buscar negocios no usa Groq: sigue aunque Groq esté sin cupo.
      cycle.steps.push(await groqStep('Priorizar', prioritizationJob, () => startPrioritization({ forceRescore: false }), (job) => `${job.succeeded} de ${job.total} puntuados`))
      // Antes de redactar: lo que quedó en «Para enviar» con una guía anterior se retira y se rehace.
      cycle.steps.push(retireOldMessages())
      cycle.steps.push(await groqStep('Redactar mensajes', composeJob, startComposition, (job) => `${job.succeeded} mensajes listos para enviar`))
      cycle.steps.push(await groqStep('Investigar lo pendiente', investigateJob, () => startInvestigation({ limit: INVESTIGATE_BATCH }), investigateSummary))
      cycle.steps.push(await step('Buscar negocios nuevos', prospectJob, startProspecting, (job) => `${job.succeeded} importados`))
      cycle.steps.push(await groqStep('Investigar los nuevos', investigateJob, () => startInvestigation({ limit: INVESTIGATE_BATCH }), investigateSummary))
    } finally {
      cycle.finishedAt = new Date().toISOString()
      state.running = false
      state.current = null
    }
  })()
  return true
}

/**
 * El modelo principal (redactor, analistas) sin cupo del día: hasta cuándo. Cuenta tanto lo que dijo
 * Groq (429 en las tres keys) como nuestras cuentas: si no alcanza para un mensaje completo, se espera.
 */
function groqPausedUntil(): number | null {
  return exhaustedUntil(keyRoles(), MODELS.researchAnalyst) ?? budgetPausedUntil(COST.message)
}

/** Un paso que usa Groq: si no hay cupo del día, se salta y lo retoma la siguiente vuelta. */
async function groqStep(name: string, job: BackgroundJob, start: () => boolean, summarize: (job: JobState) => string): Promise<StepLog> {
  const paused = groqPausedUntil()
  if (paused !== null) {
    state.waitingForGroq = true
    return { step: name, summary: `En pausa hasta las ${colombiaClock(paused)}: Groq sin cupo del día; se retoma solo`, ok: true }
  }
  return step(name, job, start, summarize)
}

/** Avisos que sí son una falla (y no un «no hacía falta»). */
const FAILURE = /no se pudo|error|falta la key|no respondi|no existe|límite por minuto/i

const CRM_UNREACHABLE = /conectar con el CRM|tardó más de/i

const investigateSummary = (job: JobState) => `${job.succeeded} de ${job.total} listos para contactar`

/** Paso local (sin Groq): retira de «Para enviar» lo redactado con una versión anterior de la guía. */
function retireOldMessages(): StepLog {
  const retired = retireStaleDrafts()
  return {
    step: 'Actualizar mensajes anteriores',
    summary: retired === 0 ? 'Nada pendiente' : `${retired} retirados para redactarlos de nuevo`,
    ok: true,
  }
}

/** Arranca un trabajo (o espera al que ya está corriendo) y espera a que termine. */
async function step(name: string, job: BackgroundJob, start: () => boolean, summarize: (job: JobState) => string): Promise<StepLog> {
  state.current = name
  // Si alguien lo lanzó a mano, se espera a que termine; si no, se lanza aquí.
  await waitFor(job)
  start()
  await waitFor(job)
  const result = job.snapshot()
  // «Nada que hacer» (cupo del día lleno, reserva completa) llega como aviso, no es una falla.
  if (result.error) {
    // Una etapa que se detuvo por el cupo del día se retoma apenas vuelva, como si la hubiera saltado.
    if (/cupo del día/i.test(result.error)) state.waitingForGroq = true
    if (CRM_UNREACHABLE.test(result.error)) state.crmUnreachable = true
    return { step: name, summary: result.error, ok: !FAILURE.test(result.error) }
  }
  return { step: name, summary: result.total === 0 ? 'Nada pendiente' : summarize(result), ok: true }
}

async function waitFor(job: BackgroundJob): Promise<void> {
  while (job.snapshot().running) await new Promise((resolve) => setTimeout(resolve, POLL_MS))
}

export function startAutopilot(): void {
  if (timer) return
  timer = setInterval(() => {
    void getSettings().then((settings) => {
      const now = new Date()
      const due = shouldRun(now, { enabled: settings.autopilotEnabled, running: state.running, lastRunAt: state.lastRunAt, startedAt: state.startedAt, intervalMinutes: settings.autopilotIntervalMinutes })
      const crmRetry = settings.autopilotEnabled && !state.running && state.crmUnreachable && withinWorkHours(now) && now.getTime() >= upcomingRun(settings.autopilotIntervalMinutes)
      const groqBack = settings.autopilotEnabled && !state.running && state.waitingForGroq && groqPausedUntil() === null && withinWorkHours(now)
      if (due || groqBack || crmRetry) runCycle()
    })
  }, TICK_MS)
}
