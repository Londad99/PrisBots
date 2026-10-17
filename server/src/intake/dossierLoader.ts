import { crm } from '../crm/crmClient.js'
import type { CrmLead, CrmResearch } from '../crm/types.js'
import { buildDossier, type Dossier } from './dossier.js'

/**
 * Ficha de un negocio que ya no está en «Listo para contactar» (por ejemplo, para escribirle
 * un toque de seguimiento cuando ya está en Contactado). Investigaciones: la más reciente primero.
 */
export async function loadDossier(leadId: number): Promise<Dossier> {
  const [lead, research] = await Promise.all([
    crm.get<CrmLead>(`/api/leads/${leadId}`),
    crm.get<CrmResearch[]>(`/api/leads/${leadId}/research`),
  ])
  return buildDossier(lead, research[0] ?? null)
}
