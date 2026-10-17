import { correctDraft } from '../agents/corrector.js'
import { checkDeliverability } from '../agents/deliverabilityQa.js'
import { checkFacts } from '../agents/factChecker.js'
import { planStrategy, type Strategy } from '../agents/strategist.js'
import { feedbackFrom, superviseDraft, type Review } from '../agents/supervisors.js'
import { writeDraft, type Draft, type TouchContext } from '../agents/writer.js'
import { citedFact, emailSignature, loadFollowUpGuide, loadMarketFacts, loadMessageGuide, type MarketFact } from '../content/content.js'
import { activeDraftFor, createDraft, listDrafts, sentThread, updateDraft, type AttemptLog, type DraftRecord } from '../db/drafts.js'
import { getLeadState, listLeadStates, logLeadEvent, saveLeadState, type LeadStage, type LeadState } from '../db/leadState.js'
import { toMarkdownDossier } from '../format/markdownDossier.js'
import type { Dossier } from '../intake/dossier.js'
import { loadDossier } from '../intake/dossierLoader.js'
import { runReceptor } from '../intake/receptor.js'
import { BackgroundJob } from '../jobs/backgroundJob.js'
import { loadPackages, type ServicePackage } from '../packages/packages.js'
import { threadSubject } from '../sequence/rules.js'
import { recipientFor } from './recipient.js'

/**
 * Etapas 3 a 5 (DISENO.md, secciones 7 y 8) para los negocios seleccionados hoy:
 * estrategia → redacción → controles → supervisión, con hasta 4 intentos.
 * Aprobado → «Para enviar». Cuatro rechazos → APLAZADO (vuelve al final de la cola).
 */
export const composeJob = new BackgroundJob()

export const MAX_ATTEMPTS = 4

interface Shared {
  packages: ServicePackage[]
  facts: MarketFact[]
  guide: string
  followUpGuide: string
  signature: string
}

/** Lo que falta por escribir: primero los toques de seguimiento (ya hay conversación), luego los nuevos. */
export function pendingToCompose(): LeadState[] {
  const pending = listLeadStates().filter(
    (state) => (state.stage === 'SEGUIMIENTO_PENDIENTE' || state.stage === 'SELECCIONADO') && !activeDraftFor(state.leadId),
  )
  return [...pending.filter((state) => state.stage === 'SEGUIMIENTO_PENDIENTE'), ...pending.filter((state) => state.stage === 'SELECCIONADO')]
}

export function startComposition(): boolean {
  return composeJob.start(async (progress) => {
    const queue = pendingToCompose()
    if (queue.length === 0) return
    const needsReceptor = queue.some((state) => state.stage === 'SELECCIONADO')
    const [entries, packages, facts, guide, followUpGuide, signature] = await Promise.all([
      needsReceptor ? runReceptor() : Promise.resolve([]), loadPackages(), loadMarketFacts(), loadMessageGuide(),
      loadFollowUpGuide(), emailSignature(),
    ])
    const dossiers = new Map(entries.map((entry) => [entry.dossier.id, entry.dossier]))
    const shared: Shared = { packages, facts, guide, followUpGuide, signature }
    progress.setTotal(queue.length)

    for (const state of queue) {
      progress.setCurrent(state.businessName)
      const isTouch = state.stage === 'SEGUIMIENTO_PENDIENTE'
      const dossier = isTouch ? null : dossiers.get(state.leadId)
      if (!isTouch && !dossier) {
        // Ya no está en «Listo para contactar» en el CRM (alguien lo movió): no se escribe.
        setStage(state.leadId, 'EN_ESPERA')
        progress.step(false)
        continue
      }
      try {
        const approved = isTouch ? await composeTouch(state, shared) : await composeFor(dossier as Dossier, state.likelyPackage, shared)
        progress.step(approved)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Error inesperado'
        logLeadEvent(state.leadId, 'orquestador', 'ERROR', { message })
        abandonDraft(state.leadId, message)
        // Sigue pendiente: la próxima redacción lo vuelve a intentar.
        setStage(state.leadId, isTouch ? 'SEGUIMIENTO_PENDIENTE' : 'SELECCIONADO')
        progress.step(false)
        // Solo se detiene todo si los siguientes también fallarían; un JSON malo solo aplaza este negocio.
        if (/cupo agotado|No se pudo conectar|Falta la key/.test(message)) {
          progress.fail(`${state.businessName}: ${message}`)
          return
        }
      }
    }
  })
}

/** Un error técnico (red, Groq) no debe dejar un borrador "en curso" que bloquee el siguiente intento. */
function abandonDraft(leadId: number, message: string): void {
  const draft = activeDraftFor(leadId)
  if (draft?.status !== 'EN_CURSO') return
  updateDraft({
    ...draft,
    status: 'APLAZADO',
    error: message,
    history: [...draft.history, { attempt: draft.attempts, problems: [`Error técnico: ${message}`], correctorChanges: [], correctorSkipped: null }],
  })
}

function setStage(leadId: number, stage: LeadStage): void {
  const state = getLeadState(leadId)
  if (state) saveLeadState({ ...state, stage, updatedAt: new Date().toISOString() })
}

async function composeFor(dossier: Dossier, suggestedPackage: string | null, shared: Shared): Promise<boolean> {
  const target = recipientFor(dossier)
  if (!target) {
    setStage(dossier.id, 'SIN_CANAL')
    return false
  }
  setStage(dossier.id, 'EN_REDACCION')
  const record = createDraft(dossier.id, dossier.businessName, target.channel, target.recipient)
  const markdown = toMarkdownDossier(dossier)

  const strategy = await planStrategy(markdown, shared.packages, shared.facts, suggestedPackage)
  const servicePackage = shared.packages.find((pack) => pack.id === strategy.packageId) ?? shared.packages[0]
  if (!servicePackage) throw new Error('No hay paquetes cargados.')
  const fact = shared.facts.find((item) => item.id === strategy.marketFactId) ?? null
  Object.assign(record, { strategy, packageId: servicePackage.id })
  logLeadEvent(dossier.id, 'estratega', 'ESTRATEGIA', strategy)
  return runAttempts({ record, dossier, markdown, channel: target.channel, strategy, servicePackage, fact, guide: shared.guide, signature: shared.signature, touch: null })
}

/** Toque de seguimiento: mismo canal, misma estrategia y mismo paquete que el primer mensaje. */
async function composeTouch(state: LeadState, shared: Shared): Promise<boolean> {
  const thread = sentThread(state.leadId)
  const first = thread[0]
  const last = thread[thread.length - 1]
  if (!first || !last || !first.strategy) {
    setStage(state.leadId, 'CONTACTADO')
    return false
  }
  const dossier = await loadDossier(state.leadId)
  const servicePackage = shared.packages.find((pack) => pack.id === first.packageId) ?? shared.packages[0]
  if (!servicePackage) throw new Error('No hay paquetes cargados.')
  setStage(state.leadId, 'EN_REDACCION')
  const record = createDraft(state.leadId, state.businessName, last.channel, last.recipient, { touch: last.touch + 1, parentId: last.id })
  Object.assign(record, { strategy: first.strategy, packageId: servicePackage.id })
  return runAttempts({
    record, dossier, markdown: toMarkdownDossier(dossier), channel: last.channel, strategy: first.strategy, servicePackage,
    fact: null,
    // La guía de los toques manda; la del primer mensaje sigue valiendo para el tono y las palabras.
    guide: `${shared.followUpGuide}\n\n---\nGuía del primer mensaje (tono y palabras):\n${shared.guide}`,
    signature: shared.signature,
    touch: {
      number: record.touch,
      previousMessages: thread.map((draft) => draft.body ?? '').filter(Boolean),
      subject: last.channel === 'EMAIL' ? threadSubject(first.subject) : null,
    },
  })
}

interface AttemptContext {
  record: DraftRecord
  dossier: Dossier
  markdown: string
  channel: DraftRecord['channel']
  strategy: Strategy
  servicePackage: ServicePackage
  fact: MarketFact | null
  guide: string
  signature: string
  touch: TouchContext | null
}

/** Redactar → corregir → controles → supervisores, hasta MAX_ATTEMPTS veces. */
async function runAttempts(context: AttemptContext): Promise<boolean> {
  const { record, dossier, markdown, channel, strategy, servicePackage, fact, guide, touch } = context
  const target = { channel }
  const shared = { guide, signature: context.signature }
  let previous: Draft | null = null
  let feedback: string[] = []
  let reviews: Review[] = []
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const written = await writeDraft({
      dossierMarkdown: markdown, businessName: dossier.businessName, channel: target.channel, strategy,
      servicePackage, fact, guide: shared.guide, feedback, previous, touch,
    })
    const correction = await correctDraft(written)
    // Los toques por correo van en el mismo hilo: el asunto lo pone el código.
    const draft = touch?.subject ? { ...correction.draft, subject: touch.subject } : correction.draft
    const controlProblems = [
      ...checkDeliverability(draft, target.channel, {
        businessName: dossier.businessName,
        contactName: dossier.contactName,
        factText: fact ? citedFact(fact, target.channel) : null,
        touch: touch?.number ?? 0,
      }),
      ...(await checkFacts(draft, markdown, servicePackage, fact)),
    ]
    reviews = controlProblems.length === 0
      ? await superviseDraft({ draft, channel: target.channel, dossierMarkdown: markdown, servicePackage, fact, guide: shared.guide, touch: touch?.number ?? 0 })
      : []
    const problems = controlProblems.length > 0 ? controlProblems : feedbackFrom(reviews)
    const log: AttemptLog = { attempt, problems, correctorChanges: correction.changes, correctorSkipped: correction.skipped }
    saveAttempt(record, draft, reviews, log, shared.signature)
    logLeadEvent(dossier.id, 'orquestador', 'INTENTO', { attempt, touch: touch?.number ?? 0, problems: problems.length })

    if (problems.length === 0) {
      finish(record, 'APROBADO', 'LISTO_PARA_ENVIAR')
      return true
    }
    previous = draft
    // Los errores de intentos anteriores también: si no, al corregir uno vuelve a cometer otro.
    const earlier = feedback.filter((item) => !problems.includes(item) && !item.startsWith('No repitas: '))
    feedback = [...problems, ...earlier.map((item) => `No repitas: ${item}`)]
  }
  finish(record, 'APLAZADO', 'APLAZADO')
  return false
}

function saveAttempt(record: DraftRecord, draft: Draft, reviews: Review[], log: AttemptLog, signature: string): void {
  Object.assign(record, {
    attempts: log.attempt,
    subject: draft.subject,
    body: draft.body,
    signature: record.channel === 'EMAIL' ? signature : null,
    reviews,
    history: [...record.history, log],
  })
  updateDraft(record)
}

function finish(record: DraftRecord, status: 'APROBADO' | 'APLAZADO', stage: LeadStage): void {
  record.status = status
  updateDraft(record)
  setStage(record.leadId, stage)
  logLeadEvent(record.leadId, 'orquestador', status, { draftId: record.id, attempts: record.attempts })
}

/**
 * Al arrancar el servidor: si se apagó a mitad de una redacción, los borradores "en curso"
 * se liberan y sus negocios vuelven a "seleccionado" para el siguiente intento.
 */
export function recoverInterruptedComposition(): number {
  const interrupted = listDrafts(['EN_CURSO'])
  for (const draft of interrupted) {
    updateDraft({ ...draft, status: 'DESCARTADO', error: 'Redacción interrumpida al reiniciar PrisBots.' })
    setStage(draft.leadId, 'SELECCIONADO')
  }
  // Si era un toque, vuelve a «toca seguimiento»; si no, a seleccionado.
  for (const state of listLeadStates().filter((item) => item.stage === 'EN_REDACCION')) {
    setStage(state.leadId, sentThread(state.leadId).length > 0 ? 'SEGUIMIENTO_PENDIENTE' : 'SELECCIONADO')
  }
  return interrupted.length
}
