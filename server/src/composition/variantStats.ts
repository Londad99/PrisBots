import { ACTIVE_VARIANTS, MESSAGE_VARIANTS, VARIANT_LABEL, type MessageVariant } from '../agents/variants.js'
import { listDrafts } from '../db/drafts.js'
import { replyClassesByLead, type ReplyClass } from '../db/inbox.js'

/**
 * Cuántos negocios respondieron a cada alternativa del primer mensaje (contenido/mensaje.md).
 * «ANTERIOR» es el mensaje largo de antes del 2026-11-01: el punto de comparación.
 */

export type VariantId = MessageVariant | 'ANTERIOR'

export interface VariantResult {
  id: VariantId
  label: string
  active: boolean
  /** Negocios a los que ya se les envió el primer mensaje. */
  sent: number
  /** Respondieron algo (una respuesta automática no cuenta). */
  replied: number
  /** Respondieron con interés o con una pregunta. */
  interested: number
}

interface FirstMessage {
  leadId: number
  variant: MessageVariant | null
}

const INTERESTED: ReadonlySet<ReplyClass> = new Set(['INTERESADO', 'PREGUNTA'])

export function computeVariantStats(firstMessages: FirstMessage[], replies: Map<number, Array<ReplyClass | null>>): VariantResult[] {
  const ids: VariantId[] = [...MESSAGE_VARIANTS, 'ANTERIOR']
  return ids.map((id) => {
    const leads = firstMessages.filter((message) => (message.variant ?? 'ANTERIOR') === id).map((message) => message.leadId)
    const classes = leads.map((leadId) => (replies.get(leadId) ?? []).filter((item) => item !== 'AUTOMATICA'))
    return {
      id,
      label: id === 'ANTERIOR' ? 'Mensaje anterior' : VARIANT_LABEL[id],
      active: id !== 'ANTERIOR' && ACTIVE_VARIANTS.includes(id),
      sent: leads.length,
      replied: classes.filter((items) => items.length > 0).length,
      interested: classes.filter((items) => items.some((item) => item !== null && INTERESTED.has(item))).length,
    }
  })
}

export function variantStats(): VariantResult[] {
  const firstMessages = listDrafts(['ENVIADO'])
    .filter((draft) => draft.touch === 0 && draft.kind === 'CONTACTO')
    .map((draft) => ({ leadId: draft.leadId, variant: draft.strategy?.variant ?? null }))
  return computeVariantStats(firstMessages, replyClassesByLead())
}
