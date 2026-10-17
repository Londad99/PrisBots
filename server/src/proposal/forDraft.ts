import { companyContact, loadMarketFacts } from '../content/content.js'
import { getDraft, sentThread, type DraftRecord } from '../db/drafts.js'
import { loadPackages } from '../packages/packages.js'
import { buildProposal, type ProposalContent, type ProposalVariant } from './content.js'
import { getLogo, type StoredLogo } from './logos.js'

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

/** El refresco por WhatsApp o Instagram (toque 2) lleva la imagen de la propuesta. */
export const PROPOSAL_TOUCH = 2

export function carriesProposalImage(draft: Pick<DraftRecord, 'channel' | 'touch'>): boolean {
  return draft.channel !== 'EMAIL' && draft.touch === PROPOSAL_TOUCH
}

export async function proposalForDraft(draftId: number, variant: ProposalVariant): Promise<{ content: ProposalContent; logo: StoredLogo | null; business: string }> {
  const draft = getDraft(draftId)
  if (!draft) throw new ProposalError('El mensaje no existe.')
  const first = draft.touch === 0 ? draft : (sentThread(draft.leadId)[0] ?? draft)
  if (!first.strategy || !first.packageId) throw new ProposalError('Ese mensaje todavía no tiene estrategia ni paquete.')

  const [packages, facts, contact, logo] = await Promise.all([loadPackages(), loadMarketFacts(), companyContact(), getLogo(draft.leadId)])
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
