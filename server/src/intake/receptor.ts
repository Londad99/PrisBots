import { crm } from '../crm/crmClient.js'
import type { CrmInteraction, CrmLead, CrmPage, CrmReviewItem } from '../crm/types.js'
import { isExcluded } from '../db/inbox.js'
import { classify, type Classification } from './classify.js'
import { buildDossier, type Dossier } from './dossier.js'

/** Máximo que acepta el CRM por página. */
const PAGE_SIZE = 100
/** Peticiones simultáneas al CRM: suficiente para ir rápido sin saturar Cloud Run. */
const CONCURRENCY = 5

export interface IntakeEntry {
  dossier: Dossier
  classification: Classification
}

/** Agente 1 (código): trae los negocios en "Listo para contactar" y los deja listos para los agentes. */
export async function runReceptor(): Promise<IntakeEntry[]> {
  const queue = await fetchReviewQueue()
  return mapWithConcurrency(queue, CONCURRENCY, async ({ lead, latestResearch }) => {
    const [fullLead, interactions] = await Promise.all([
      crm.get<CrmLead>(`/api/leads/${lead.id}`),
      crm.get<CrmInteraction[]>(`/api/leads/${lead.id}/interactions`),
    ])
    const dossier = buildDossier(fullLead, latestResearch)
    // Quien pidió la baja o cuyo correo rebotó no vuelve a la cola, aunque su ficha siga igual en el CRM.
    const contacts = [dossier.email, dossier.phone, dossier.whatsapp, dossier.socials.instagramHandle]
    if (contacts.some((value) => value && isExcluded(value))) {
      return { dossier, classification: { lane: 'EXCLUIDO' as const, reasons: ['Pidió no recibir mensajes o su correo rebotó'] } }
    }
    return { dossier, classification: classify(dossier, fullLead.email, interactions) }
  })
}

async function fetchReviewQueue(): Promise<CrmReviewItem[]> {
  const items: CrmReviewItem[] = []
  for (let page = 0; ; page++) {
    const result = await crm.get<CrmPage<CrmReviewItem>>(`/api/review?page=${page}&size=${PAGE_SIZE}`)
    items.push(...result.content)
    if (page + 1 >= result.totalPages) return items
  }
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = []
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await mapper(items[index] as T)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}
