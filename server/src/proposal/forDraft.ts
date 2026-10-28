import { companyContact, loadMarketFacts } from '../content/content.js'
import { colombiaDatePlusDays } from '../execution/markSent.js'
import { getDraft, sentThread } from '../db/drafts.js'
import { loadAllPackages } from '../packages/packages.js'
import { buildProposal, type ProposalContent, type ProposalVariant } from './content.js'
import { getLogo, type StoredLogo } from './logos.js'
import { renderProposalPdf } from './pdf.js'

/**
 * La propuesta de un mensaje concreto: estrategia y paquete del primer mensaje del hilo,
 * el dato de mercado de ese paquete y el logo del negocio (si lo hay). Sin LLM.
 */

export class ProposalError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProposalError'
  }
}


export async function proposalForDraft(draftId: number, variant: ProposalVariant): Promise<{ content: ProposalContent; logo: StoredLogo | null; business: string }> {
  const draft = getDraft(draftId)
  if (!draft) throw new ProposalError('El mensaje no existe.')
  const first = draft.touch === 0 ? draft : (sentThread(draft.leadId)[0] ?? draft)
  if (!first.strategy || !first.packageId) throw new ProposalError('Ese mensaje todavía no tiene estrategia ni paquete.')

  const [packages, facts, contact, logo] = await Promise.all([loadAllPackages(), loadMarketFacts(), companyContact(), getLogo(draft.leadId)])
  const servicePackage = packages.find((pack) => pack.id === first.packageId)
  if (!servicePackage) throw new ProposalError(`El paquete «${first.packageId}» ya no existe en paquetes/.`)
  const content = buildProposal({
    business: draft.business,
    strategy: first.strategy,
    servicePackage,
    fact: facts.find((fact) => fact.paquetes.includes(servicePackage.id)) ?? null,
    variant,
    website: contact.website,
    whatsapp: contact.phone,
  })
  return { content, logo, business: draft.business }
}

/** «La Espiga» → propuesta-la-espiga.pdf */
export function proposalFileName(business: string, extension: string): string {
  const slug = business.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase()
  return `propuesta-${slug || 'negocio'}.${extension}`
}

export const formatProposalDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })

/** El PDF con precio que va adjunto en la respuesta por correo. */
export async function proposalPdfForDraft(draftId: number): Promise<{ filename: string; content: Buffer; contentType: string }> {
  const { content, logo, business } = await proposalForDraft(draftId, 'RESPUESTA')
  const pdf = await renderProposalPdf(content, logo, formatProposalDate(colombiaDatePlusDays(0)))
  return { filename: proposalFileName(business, 'pdf'), content: pdf, contentType: 'application/pdf' }
}
