import { filterBusiness } from '../agents/businessFilter.js'
import { draftResearch, type ResearchDraft } from '../agents/researchAnalyst.js'
import { superviseResearch } from '../agents/researchSupervisor.js'
import type { CrmLead } from '../crm/types.js'
import { decidedLeadIds, saveProspectLead, type ProspectOutcome } from '../db/prospectLeads.js'
import { toMarkdownDossier } from '../format/markdownDossier.js'
import { buildDossier } from '../intake/dossier.js'
import { pendingToCompose } from '../composition/composeJob.js'
import { BackgroundJob } from '../jobs/backgroundJob.js'
import { canInvestigate } from '../llm/dailyBudget.js'
import { loadPackages, type ServicePackage } from '../packages/packages.js'
import { botUserId } from './crmPlaces.js'
import {
  analyzeLead, applyContact, changeStatus, createResearch, discardLead, getLead, pendingBotLeads, type DiscardReason, type WebsiteAnalysis,
} from './crmInvestigation.js'
import { contactFieldsToApply, ruleVerdict } from './filter.js'
import { analysisSection, codeChecks, toResearchRequest } from './research.js'

/**
 * Agentes 3 a 7 del bot prospector (fase 7b): investigar, filtrar, analizar, supervisar y
 * registrar los negocios que importó el bot. Al final cada uno queda listo para contactar,
 * descartado con su motivo en el CRM, o en «Dudosos».
 */
export const investigateJob = new BackgroundJob()

/** Negocios por tanda: cada uno gasta 2 a 6 llamadas a Groq. */
export const DEFAULT_BATCH = 10
/** Con el esquema tolerante del analista, el tercer intento casi nunca salvaba nada y gastaba cupo. */
const MAX_ATTEMPTS = 2
/** Errores que harían fallar también a los negocios siguientes. */
const FATAL_ERROR = /cupo agotado|No se pudo conectar|Falta la key/

interface RunOptions {
  limit: number
  /** Solo estos negocios (por ejemplo, un dudoso que decidiste seguir). */
  leadIds?: number[]
  /** Saltar el filtro de rubro y la duda del analista: lo decidiste tú. */
  force?: boolean
}

export function startInvestigation(options: RunOptions): boolean {
  return investigateJob.start(async (progress) => {
    const [ownerId, packages] = await Promise.all([botUserId(), loadPackages()])
    const decided = decidedLeadIds()
    const ids = options.leadIds ?? (await pendingBotLeads(ownerId)).map((lead) => lead.id).filter((id) => !decided.has(id))
    const queue = ids.slice(0, options.limit)
    progress.setTotal(queue.length)
    for (const leadId of queue) {
      // Lo ya investigado y pendiente de redactar va primero: el cupo que necesita no se gasta investigando.
      const pending = pendingToCompose().length
      if (!canInvestigate(pending)) {
        progress.fail(`Lo que queda hoy de Groq se guarda para redactar los ${pending} mensajes pendientes; se sigue investigando en la próxima vuelta.`)
        return
      }
      progress.setCurrent(`Negocio #${leadId}`)
      try {
        const outcome = await investigateOne(leadId, packages, options.force ?? false, (label) => progress.setCurrent(label))
        progress.step(outcome === 'LISTO')
      } catch (error) {
        // Sin cupo de Groq o sin CRM, los siguientes también fallarían: se detiene la tanda.
        progress.step(false)
        progress.fail(error instanceof Error ? error.message : 'Error inesperado')
        return
      }
    }
  })
}

type Report = (label: string) => void

async function investigateOne(leadId: number, packages: ServicePackage[], force: boolean, report: Report): Promise<ProspectOutcome> {
  const detail: string[] = []
  let business = `#${leadId}`
  try {
    let lead = await getLead(leadId)
    business = lead.businessName
    report(`${business}: analizando su enlace`)
    const analysis = await analyzeLead(leadId)
    lead = await copyVerifiedContact(lead, analysis, detail)

    const verdict = ruleVerdict(lead, analysis)
    if (verdict.decision === 'DESCARTAR') return await discard(lead, verdict.reason, verdict.note, detail)

    const ficha = `${toMarkdownDossier(buildDossier(lead, null))}\n\n${analysisSection(analysis)}`
    if (!force) {
      report(`${business}: ¿es del rubro?`)
      const filtered = await filterBusiness(ficha)
      if (!filtered) detail.push('El filtro local (Ollama) no respondió: se siguió sin él.')
      else if (filtered.decision === 'NO') return await discard(lead, filtered.chain ? 'OTRO' : 'NO_ES_DEL_RUBRO', filtered.reason, detail)
      else if (filtered.decision === 'DUDOSO') return save(lead, 'DUDOSO', filtered.reason, null, detail)
    }

    report(`${business}: escribiendo la investigación`)
    const draft = await writeApprovedResearch(ficha, analysis, packages, force, detail)
    if (!draft) return save(lead, 'DUDOSO', detail.at(-1) ?? 'No se logró una investigación aprobada.', null, detail)

    await changeStatus(leadId, 'INVESTIGANDO')
    await createResearch(leadId, toResearchRequest(draft, analysis))
    await changeStatus(leadId, 'LISTO_PARA_CONTACTAR')
    return save(lead, 'LISTO', `Listo para contactar (${draft.paquete}).`, draft.nivel, detail)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error inesperado'
    detail.push(`Error: ${message}`)
    saveProspectLead({ leadId, business, outcome: 'ERROR', reason: message.slice(0, 300), level: null, detail })
    if (FATAL_ERROR.test(message)) throw error
    return 'ERROR'
  }
}

/** Analista → controles del código → supervisor, hasta 3 intentos con todos los problemas acumulados. */
async function writeApprovedResearch(
  ficha: string, analysis: WebsiteAnalysis, packages: ServicePackage[], force: boolean, detail: string[],
): Promise<ResearchDraft | null> {
  let previous: ResearchDraft | null = null
  let feedback: string[] = []
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const draft = await draftResearch({ fichaMarkdown: ficha, packages, feedback, previous })
    if (draft.dudoso && !force) {
      detail.push(`El analista no se atrevió: ${draft.motivoDuda ?? 'faltan datos'}.`)
      return null
    }
    const codeProblems = codeChecks(draft, ficha, analysis, packages)
    const problems = codeProblems.length > 0 ? codeProblems : await superviseResearch(ficha, draft)
    if (problems.length === 0) {
      detail.push(`Investigación aprobada en el intento ${attempt}.`)
      return draft
    }
    detail.push(`Intento ${attempt}: ${problems.join(' · ')}`)
    previous = draft
    feedback = [...new Set([...problems, ...feedback])]
  }
  detail.push(`No pasó la supervisión en ${MAX_ATTEMPTS} intentos.`)
  return null
}

/** Copia a la ficha lo encontrado que se pudo verificar, y devuelve la ficha actualizada. */
async function copyVerifiedContact(lead: CrmLead, analysis: WebsiteAnalysis, detail: string[]): Promise<CrmLead> {
  const fields = contactFieldsToApply(lead, analysis)
  if (fields.length === 0) return lead
  await applyContact(lead.id, fields)
  detail.push(`Datos copiados a la ficha: ${fields.join(', ').toLowerCase()}.`)
  return getLead(lead.id)
}

async function discard(lead: CrmLead, reason: DiscardReason, note: string, detail: string[]): Promise<ProspectOutcome> {
  await discardLead(lead.id, reason, note)
  return save(lead, 'DESCARTADO', note, null, detail)
}

function save(lead: CrmLead, outcome: ProspectOutcome, reason: string, level: string | null, detail: string[]): ProspectOutcome {
  saveProspectLead({ leadId: lead.id, business: lead.businessName, outcome, reason: reason.slice(0, 300), level, detail })
  return outcome
}
