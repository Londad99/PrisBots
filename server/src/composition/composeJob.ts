import { correctDraft } from '../agents/corrector.js'
import { checkDeliverability } from '../agents/deliverabilityQa.js'
import { writeFirstMessage } from '../agents/firstMessage.js'
import { feedbackFrom, reviewDraft, type Review } from '../agents/reviewer.js'
import type { Strategy } from '../agents/strategist.js'
import { nextVariant, type MessageVariant } from '../agents/variants.js'
import { writeDraft, type Draft, type ReplyContext, type TouchContext } from '../agents/writer.js'
import { citedFact, emailSignature, loadFollowUpGuide, loadMarketFacts, loadMessageGuide, loadReplyGuide, type MarketFact } from '../content/content.js'
import { activeDraftFor, createDraft, listDrafts, recipientTakenBy, sentThread, updateDraft, type AttemptLog, type DraftRecord } from '../db/drafts.js'
import { latestInterestedReply } from '../db/inbox.js'
import { getLeadState, listLeadStates, logLeadEvent, saveLeadState, type LeadStage, type LeadState } from '../db/leadState.js'
import { toMarkdownDossier } from '../format/markdownDossier.js'
import type { Dossier } from '../intake/dossier.js'
import { loadDossier } from '../intake/dossierLoader.js'
import { runReceptor } from '../intake/receptor.js'
import { BackgroundJob } from '../jobs/backgroundJob.js'
import { colombiaClock } from '../llm/groq.js'
import { budgetPausedUntil, COST } from '../llm/dailyBudget.js'
import { loadAllPackages, loadPackages, type ServicePackage } from '../packages/packages.js'
import { threadSubject } from '../sequence/rules.js'
import { recipientFor } from './recipient.js'
import { replyContactFor } from '../replies/replyContact.js'

/**
 * Etapas 3 a 5 (DISENO.md, secciones 7 y 8) para los negocios seleccionados:
 * redacción (con el enfoque, en una llamada) → corrector local → QA en código → revisor, con hasta 2 intentos.
 * Aprobado → «Para enviar». Dos rechazos → APLAZADO (vuelve al final de la cola).
 * Antes de cada negocio se mira el cupo del día: no se empieza un mensaje que no se pueda terminar.
 */
export const composeJob = new BackgroundJob()

export const MAX_ATTEMPTS = 2

interface Shared {
  packages: ServicePackage[]
  /** Nichos de Labs: solo se les ofrecen a sus negocios, con su guía sumada a la general. */
  niches: ServicePackage[]
  facts: MarketFact[]
  guide: string
  followUpGuide: string
  replyGuide: string
  signature: string
}

/** Su respuesta llega a los agentes como parte de la ficha; tope para no inflar el prompt. */
const MAX_REPLY_CHARS = 2_000

/** Orden de la redacción: primero quien respondió con interés, luego los toques (ya hay conversación) y al final los nuevos. */
const COMPOSE_ORDER: LeadStage[] = ['POR_RESPONDER', 'SEGUIMIENTO_PENDIENTE', 'SELECCIONADO']

export function pendingToCompose(): LeadState[] {
  const pending = listLeadStates().filter((state) => COMPOSE_ORDER.includes(state.stage) && !activeDraftFor(state.leadId))
  return COMPOSE_ORDER.flatMap((stage) => pending.filter((state) => state.stage === stage))
}

/** Si se interrumpe la redacción, el negocio vuelve a esta etapa para el siguiente intento. */
function retryStage(kind: DraftRecord['kind'], hasThread: boolean): LeadStage {
  if (kind === 'RESPUESTA') return 'POR_RESPONDER'
  return hasThread ? 'SEGUIMIENTO_PENDIENTE' : 'SELECCIONADO'
}

/** Sin opciones, todo lo pendiente; con `leadIds`, solo esos negocios (por ejemplo, una prueba con pocos). */
export function startComposition(options: { leadIds?: number[] } = {}): boolean {
  return composeJob.start(async (progress) => {
    const pending = pendingToCompose()
    const queue = options.leadIds ? pending.filter((state) => options.leadIds?.includes(state.leadId)) : pending
    if (queue.length === 0) return
    const needsReceptor = queue.some((state) => state.stage === 'SELECCIONADO')
    const [entries, packages, allPackages, facts, guide, followUpGuide, replyGuide, signature] = await Promise.all([
      needsReceptor ? runReceptor() : Promise.resolve([]), loadPackages(), loadAllPackages(), loadMarketFacts(), loadMessageGuide(),
      loadFollowUpGuide(), loadReplyGuide(), emailSignature(),
    ])
    const dossiers = new Map(entries.map((entry) => [entry.dossier.id, entry.dossier]))
    const niches = allPackages.filter((pack) => pack.niche !== null)
    const shared: Shared = { packages, niches, facts, guide, followUpGuide, replyGuide, signature }
    progress.setTotal(queue.length)

    for (const state of queue) {
      const paused = budgetPausedUntil(COST.message)
      if (paused !== null) {
        progress.fail(`Cupo del día de Groq casi agotado: no alcanza para otro mensaje completo. Vuelve a las ${colombiaClock(paused)} y sigue solo.`)
        return
      }
      progress.setCurrent(state.businessName)
      const isReply = state.stage === 'POR_RESPONDER'
      const isTouch = state.stage === 'SEGUIMIENTO_PENDIENTE'
      const dossier = isTouch || isReply ? null : dossiers.get(state.leadId)
      if (!isTouch && !isReply && !dossier) {
        // Ya no está en «Listo para contactar» en el CRM (alguien lo movió): no se escribe.
        setStage(state.leadId, 'EN_ESPERA')
        progress.step(false)
        continue
      }
      try {
        const approved = isReply
          ? await composeReply(state, shared)
          : isTouch ? await composeTouch(state, shared) : await composeFor(dossier as Dossier, state.likelyPackage, shared)
        progress.step(approved)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Error inesperado'
        logLeadEvent(state.leadId, 'orquestador', 'ERROR', { message })
        abandonDraft(state.leadId, message)
        // Sigue pendiente: la próxima redacción lo vuelve a intentar.
        setStage(state.leadId, retryStage(isReply ? 'RESPUESTA' : 'CONTACTO', isTouch))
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
  const twin = recipientTakenBy(target.recipient, dossier.id, ['EN_CURSO', 'APROBADO', 'PROGRAMADO', 'APLAZADO', 'ENVIADO'])
  if (twin) {
    // El mismo negocio dos veces en el CRM: no se gasta cupo en redactarle otra vez.
    setStage(dossier.id, 'DESCARTADO')
    logLeadEvent(dossier.id, 'orquestador', 'DUPLICADO', { recipient: target.recipient, otherLeadId: twin.leadId })
    return false
  }
  setStage(dossier.id, 'EN_REDACCION')
  const record = createDraft(dossier.id, dossier.businessName, target.channel, target.recipient)
  const markdown = toMarkdownDossier(dossier)

  const variant = nextVariant(variantsInUse())
  // Un negocio de un nicho de Labs solo recibe la oferta de su nicho, con su guía sumada a la general.
  const niche = shared.niches.find((pack) => pack.id === suggestedPackage) ?? null
  const packages = niche ? [niche] : shared.packages
  const guide = niche ? withNicheGuide(shared.guide, niche) : shared.guide
  const { strategy, draft } = await writeFirstMessage({
    dossierMarkdown: markdown, businessName: dossier.businessName, channel: target.channel, packages,
    facts: shared.facts, guide, suggestedPackage, strongGoogleMaps: dossier.googleMaps.strong, variant,
  })
  const servicePackage = packages.find((pack) => pack.id === strategy.packageId) ?? packages[0]
  if (!servicePackage) throw new Error('No hay paquetes cargados.')
  Object.assign(record, { strategy, packageId: servicePackage.id })
  logLeadEvent(dossier.id, 'redactor', 'ESTRATEGIA', strategy)
  // El primer mensaje no cita datos de mercado: el dato elegido queda en la estrategia para la respuesta.
  return runAttempts({ record, dossier, markdown, channel: target.channel, strategy, servicePackage, fact: null, guide, signature: shared.signature, touch: null, reply: null, variant, firstDraft: draft })
}

/** La guía general manda en la forma; la del nicho dice de qué hablarle a ese rubro. */
function withNicheGuide(guide: string, niche: ServicePackage): string {
  return niche.niche?.guide ? `${guide}\n\n---\n## Para este nicho (${niche.name})\n${niche.niche.guide}` : guide
}

/** El paquete del primer mensaje, sea de los de siempre o un nicho de Labs. */
function packageOf(shared: Shared, packageId: string | null): ServicePackage | undefined {
  return [...shared.packages, ...shared.niches].find((pack) => pack.id === packageId) ?? shared.packages[0]
}

/** Primeros mensajes por alternativa, enviados o en camino: el siguiente negocio recibe la que va atrás. */
function variantsInUse(): Partial<Record<MessageVariant, number>> {
  const used: Partial<Record<MessageVariant, number>> = {}
  for (const draft of listDrafts(['EN_CURSO', 'APROBADO', 'PROGRAMADO', 'ENVIADO'])) {
    const variant = draft.strategy?.variant
    if (draft.touch === 0 && draft.kind === 'CONTACTO' && variant) used[variant] = (used[variant] ?? 0) + 1
  }
  return used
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
  const servicePackage = packageOf(shared, first.packageId)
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
    reply: null,
    variant: null,
  })
}

/**
 * Respuesta a quien contestó con interés o con una pregunta (fase 5b): mismo canal y paquete,
 * con su mensaje en la ficha. La propuesta (PDF por correo, imagen por chat) la arma el código.
 */
async function composeReply(state: LeadState, shared: Shared): Promise<boolean> {
  const thread = sentThread(state.leadId)
  const first = thread[0]
  const last = thread[thread.length - 1]
  const inbound = latestInterestedReply(state.leadId)
  if (!first || !last || !first.strategy || !inbound) {
    setStage(state.leadId, 'RESPONDIO')
    return false
  }
  const dossier = await loadDossier(state.leadId)
  const servicePackage = packageOf(shared, first.packageId)
  if (!servicePackage) throw new Error('No hay paquetes cargados.')
  setStage(state.leadId, 'EN_REDACCION')
  // Si contestó por chat pero pidió la propuesta por correo, la respuesta va por correo a esa dirección.
  const redirect = last.channel === 'EMAIL' ? null : replyContactFor(state.leadId)
  const channel = redirect?.channel ?? last.channel
  const record = createDraft(state.leadId, state.businessName, channel, redirect?.recipient ?? last.recipient, {
    touch: last.touch, parentId: last.id, kind: 'RESPUESTA', inboxId: inbound.id,
  })
  Object.assign(record, { strategy: first.strategy, packageId: servicePackage.id })
  const said = (inbound.body?.trim() || inbound.summary || 'Respondió con interés, sin más detalle.').slice(0, MAX_REPLY_CHARS)
  const where = last.channel === 'INSTAGRAM' ? 'Instagram' : 'WhatsApp'
  const theirWords = redirect ? `${said}\n\n(Nos escribió por ${where} y pidió que le mandáramos la propuesta a este correo.)` : said
  return runAttempts({
    record, dossier, markdown: `${toMarkdownDossier(dossier)}\n\n## Lo que nos respondió\n${theirWords}`, channel,
    strategy: first.strategy, servicePackage, fact: null,
    guide: `${shared.replyGuide}\n\n---\nGuía del primer mensaje (tono y palabras):\n${shared.guide}`,
    signature: shared.signature,
    touch: null,
    reply: {
      previousMessages: thread.map((draft) => draft.body ?? '').filter(Boolean),
      subject: last.channel === 'EMAIL' ? threadSubject(inbound.subject ?? first.subject) : redirect ? `Propuesta para ${state.businessName}` : null,
      priceDefined: servicePackage.setupPriceCop !== null || servicePackage.monthlyPriceCop !== null,
    },
    variant: null,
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
  reply: ReplyContext | null
  /** Primer mensaje: la alternativa que le tocó. */
  variant: MessageVariant | null
  /** El primer mensaje ya viene escrito junto con su enfoque: el primer intento no vuelve a llamar al redactor. */
  firstDraft?: Draft
}

/** Redactar → corregir → QA en código → revisor, hasta MAX_ATTEMPTS veces. */
async function runAttempts(context: AttemptContext): Promise<boolean> {
  const { record, dossier, markdown, channel, strategy, servicePackage, fact, guide, touch, reply, variant } = context
  const target = { channel }
  const shared = { guide, signature: context.signature }
  let previous: Draft | null = null
  let feedback: string[] = []
  let reviews: Review[] = []
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const written = attempt === 1 && context.firstDraft ? context.firstDraft : await writeDraft({
      dossierMarkdown: markdown, businessName: dossier.businessName, channel: target.channel, strategy,
      servicePackage, fact, guide: shared.guide, feedback, previous, touch, reply, variant,
    })
    const correction = await correctDraft(written)
    // Los toques y las respuestas por correo van en el mismo hilo: el asunto lo pone el código.
    const threadSubjectLine = touch?.subject ?? reply?.subject ?? null
    const draft = threadSubjectLine ? { ...correction.draft, subject: threadSubjectLine } : correction.draft
    const controlProblems = [
      ...checkDeliverability(draft, target.channel, {
        businessName: dossier.businessName,
        contactName: dossier.contactName,
        factText: fact ? citedFact(fact, target.channel) : null,
        touch: touch?.number ?? 0,
        reply: reply !== null,
        strongGoogleMaps: dossier.googleMaps.strong,
        lowGoogleRating: dossier.googleMaps.level === 'NOTA_BAJA',
        variant,
      }),
    ]
    // El QA en código es gratis: si ya encontró algo, no se gasta la llamada del revisor.
    const review = controlProblems.length === 0
      ? await reviewDraft({ draft, channel: target.channel, dossierMarkdown: markdown, servicePackage, fact, guide: shared.guide, touch: touch?.number ?? 0, reply: reply !== null, variant })
      : null
    reviews = review ? [review] : []
    const problems = review ? feedbackFrom(review) : controlProblems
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
  // Respuesta → por responder; toque → toca seguimiento; primer mensaje → seleccionado.
  for (const draft of interrupted) {
    updateDraft({ ...draft, status: 'DESCARTADO', error: 'Redacción interrumpida al reiniciar PrisBots.' })
    setStage(draft.leadId, retryStage(draft.kind, sentThread(draft.leadId).length > 0))
  }
  for (const state of listLeadStates().filter((item) => item.stage === 'EN_REDACCION')) {
    setStage(state.leadId, retryStage('CONTACTO', sentThread(state.leadId).length > 0))
  }
  return interrupted.length
}
