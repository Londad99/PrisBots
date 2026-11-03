import { randomUUID } from 'node:crypto'
import { listDrafts, type DraftStatus } from '../db/drafts.js'
import { getValue, replyClassesByLead, setValue, type ReplyClass } from '../db/inbox.js'
import { prospectOutcomes, type ProspectOutcome } from '../db/prospectLeads.js'
import { categoryIds, categoryKey, leadsInCategory } from '../prospecting/crmPlaces.js'
import { loadAllPackages, type Niche, type NicheState, type ServicePackage } from '../packages/packages.js'

/**
 * Prismond Labs (docs/plan-mensajes-precios-labs.md, tema 7): un nicho se valida antes de
 * construir el producto. Se contactan 100 negocios; con 3 anticipos o más se construye; sin
 * ninguno se descarta; con 1 o 2 se amplía a 150 antes de decidir. Más de 150, no.
 */

export const CONTACT_GOAL = 100
export const EXTENDED_GOAL = 150
export const DEPOSITS_TO_BUILD = 3

/** Lo que dice la regla hoy: el dueño decide si cambia la etapa del nicho. */
export type LabsVerdict = 'SEGUIR' | 'CONSTRUIR' | 'AMPLIAR' | 'DESCARTAR'

export function labsVerdict(contacted: number, deposits: number): { verdict: LabsVerdict; goal: number } {
  if (deposits >= DEPOSITS_TO_BUILD) return { verdict: 'CONSTRUIR', goal: CONTACT_GOAL }
  if (contacted < CONTACT_GOAL) return { verdict: 'SEGUIR', goal: CONTACT_GOAL }
  if (deposits === 0) return { verdict: 'DESCARTAR', goal: CONTACT_GOAL }
  if (contacted < EXTENDED_GOAL) return { verdict: 'AMPLIAR', goal: EXTENDED_GOAL }
  return { verdict: 'DESCARTAR', goal: EXTENDED_GOAL }
}

/** Un anticipo que dejó un negocio del nicho: lo registras tú (el cobro va por fuera del CRM). */
export interface Deposit {
  id: string
  business: string
  amountCop: number | null
  /** AAAA-MM-DD */
  date: string
}

const depositsKey = (nicheId: string) => `labs:anticipos:${nicheId}`

export function listDeposits(nicheId: string): Deposit[] {
  try {
    return JSON.parse(getValue(depositsKey(nicheId)) ?? '[]') as Deposit[]
  } catch {
    return []
  }
}

export function addDeposit(nicheId: string, deposit: Omit<Deposit, 'id'>): Deposit {
  const saved = { id: randomUUID(), ...deposit }
  setValue(depositsKey(nicheId), JSON.stringify([...listDeposits(nicheId), saved]))
  return saved
}

export function removeDeposit(nicheId: string, depositId: string): boolean {
  const deposits = listDeposits(nicheId)
  const kept = deposits.filter((deposit) => deposit.id !== depositId)
  setValue(depositsKey(nicheId), JSON.stringify(kept))
  return kept.length < deposits.length
}

export interface NicheReport {
  id: string
  name: string
  category: string
  searchTerms: string[]
  state: NicheState
  dailyQuota: number
  /** Primer mensaje enviado. */
  contacted: number
  replied: number
  interested: number
  deposits: Deposit[]
  verdict: LabsVerdict
  goal: number
}

const INTERESTED: ReadonlySet<ReplyClass> = new Set(['INTERESADO', 'PREGUNTA'])

/** Cuenta por nicho a quién se le escribió y cómo respondió. Función pura. */
export function nicheReport(
  pack: Pick<ServicePackage, 'id' | 'name'> & { niche: Niche },
  contactedLeads: number[],
  replies: Map<number, Array<ReplyClass | null>>,
  deposits: Deposit[],
): NicheReport {
  const classes = contactedLeads.map((leadId) => (replies.get(leadId) ?? []).filter((item) => item !== 'AUTOMATICA'))
  const { verdict, goal } = labsVerdict(contactedLeads.length, deposits.length)
  return {
    id: pack.id,
    name: pack.name,
    category: pack.niche.category,
    searchTerms: pack.niche.searchTerms,
    state: pack.niche.state,
    dailyQuota: pack.niche.dailyQuota,
    contacted: contactedLeads.length,
    replied: classes.filter((items) => items.length > 0).length,
    interested: classes.filter((items) => items.some((item) => item !== null && INTERESTED.has(item))).length,
    deposits,
    verdict,
    goal,
  }
}

/** Dónde va cada negocio del nicho, del más atrasado al más avanzado; dudosos y descartados aparte. */
export const NICHE_LEAD_STAGES = ['POR_INVESTIGAR', 'POR_REDACTAR', 'PARA_ENVIAR', 'APLAZADO', 'ENVIADO', 'RESPONDIO', 'INTERESADO', 'DUDOSO', 'DESCARTADO'] as const
export type NicheLeadStage = (typeof NICHE_LEAD_STAGES)[number]

export interface NicheLead {
  leadId: number
  business: string
  city: string | null
  importedAt: string
  stage: NicheLeadStage
  /** Cuándo salió el primer mensaje. */
  sentAt: string | null
}

/** La etapa de un negocio según lo que decidió el bot, sus mensajes y sus respuestas. Función pura. */
export function nicheLeadStage(input: {
  outcome: ProspectOutcome | null
  draftStatuses: DraftStatus[]
  replies: Array<ReplyClass | null>
}): NicheLeadStage {
  const answers = input.replies.filter((item) => item !== 'AUTOMATICA')
  if (answers.some((item) => item !== null && INTERESTED.has(item))) return 'INTERESADO'
  if (answers.length > 0) return 'RESPONDIO'
  const statuses = new Set(input.draftStatuses)
  if (statuses.has('ENVIADO')) return 'ENVIADO'
  if (statuses.has('APROBADO') || statuses.has('PROGRAMADO')) return 'PARA_ENVIAR'
  if (statuses.has('APLAZADO')) return 'APLAZADO'
  if (statuses.has('EN_CURSO') || input.outcome === 'LISTO') return 'POR_REDACTAR'
  if (input.outcome === 'DESCARTADO') return 'DESCARTADO'
  if (input.outcome === 'DUDOSO') return 'DUDOSO'
  return 'POR_INVESTIGAR'
}

/** Los negocios del nicho (por su categoría del CRM) con la etapa de cada uno. */
export async function nicheLeads(pack: { niche: Niche }): Promise<NicheLead[]> {
  const categoryId = (await categoryIds()).get(categoryKey(pack.niche.category))
  if (!categoryId) return []
  const leads = await leadsInCategory(categoryId)
  const ids = new Set(leads.map((lead) => lead.id))
  const drafts = listDrafts(['EN_CURSO', 'APROBADO', 'PROGRAMADO', 'APLAZADO', 'ENVIADO']).filter((draft) => ids.has(draft.leadId))
  const outcomes = prospectOutcomes([...ids])
  const replies = replyClassesByLead()
  return leads.map((lead) => {
    const own = drafts.filter((draft) => draft.leadId === lead.id)
    const firstSent = own.find((draft) => draft.status === 'ENVIADO' && draft.kind === 'CONTACTO' && draft.touch === 0)
    return {
      leadId: lead.id,
      business: lead.businessName,
      city: lead.city,
      importedAt: lead.createdAt,
      stage: nicheLeadStage({ outcome: outcomes.get(lead.id) ?? null, draftStatuses: own.map((draft) => draft.status), replies: replies.get(lead.id) ?? [] }),
      sentAt: firstSent?.sentAt ?? null,
    }
  })
}

export async function labsReports(): Promise<NicheReport[]> {
  const niches = (await loadAllPackages()).filter((pack): pack is ServicePackage & { niche: Niche } => pack.niche !== null)
  const firstMessages = listDrafts(['ENVIADO']).filter((draft) => draft.touch === 0 && draft.kind === 'CONTACTO')
  const replies = replyClassesByLead()
  return niches.map((pack) => {
    const leads = firstMessages.filter((draft) => draft.packageId === pack.id).map((draft) => draft.leadId)
    return nicheReport(pack, [...new Set(leads)], replies, listDeposits(pack.id))
  })
}
