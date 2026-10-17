import { Hono } from 'hono'
import { CrmError } from '../crm/crmClient.js'
import type { LeadPriority, OpportunityLevel } from '../crm/types.js'
import { estimateTokens } from '../format/labels.js'
import { toMarkdownDossier } from '../format/markdownDossier.js'
import { toBatchRows, toToonBatch } from '../format/toonBatch.js'
import type { IntakeLane } from '../intake/classify.js'
import type { EmailKind } from '../intake/dossier.js'
import { runReceptor } from '../intake/receptor.js'

export interface IntakeItem {
  id: number
  businessName: string
  category: string | null
  city: string | null
  priority: LeadPriority | null
  opportunityLevel: OpportunityLevel | null
  emailKind: EmailKind | null
  readySince: string
  lane: IntakeLane
  reasons: string[]
  markdown: string
}

export interface IntakeResponse {
  fetchedAt: string
  counts: Record<IntakeLane, number> & { total: number }
  items: IntakeItem[]
  /** Lote de los LISTO tal como lo recibirán los analizadores, y su tamaño frente a JSON. */
  batch: { toon: string; toonTokens: number; jsonTokens: number }
}

export const intakeRoutes = new Hono().get('/', async (c) => {
  let entries
  try {
    entries = await runReceptor()
  } catch (error) {
    const message = error instanceof CrmError ? error.message : 'Error inesperado al leer el CRM'
    return c.json({ message }, 502)
  }

  const items: IntakeItem[] = entries.map(({ dossier, classification }) => ({
    id: dossier.id,
    businessName: dossier.businessName,
    category: dossier.category,
    city: dossier.city,
    priority: dossier.priority,
    opportunityLevel: dossier.research?.opportunityLevel ?? null,
    emailKind: dossier.emailKind,
    readySince: dossier.readySince,
    lane: classification.lane,
    reasons: classification.reasons,
    markdown: toMarkdownDossier(dossier),
  }))
  const ready = entries.filter((entry) => entry.classification.lane === 'LISTO').map((entry) => entry.dossier)
  const toon = toToonBatch(ready)
  const count = (lane: IntakeLane) => items.filter((item) => item.lane === lane).length

  const body: IntakeResponse = {
    fetchedAt: new Date().toISOString(),
    counts: { total: items.length, LISTO: count('LISTO'), SIN_CORREO: count('SIN_CORREO'), EXCLUIDO: count('EXCLUIDO') },
    items,
    batch: {
      toon,
      toonTokens: estimateTokens(toon),
      jsonTokens: estimateTokens(JSON.stringify({ lote: toBatchRows(ready) })),
    },
  }
  return c.json(body)
})
