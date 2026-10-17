import type { CrmInteraction } from '../crm/types.js'
import type { Dossier } from './dossier.js'

/**
 * Carril de cada negocio al salir del receptor:
 * - LISTO: pasa a la priorización.
 * - SIN_CORREO: se guarda aparte (WhatsApp más adelante, o que un operador consiga el correo).
 * - EXCLUIDO: no se contacta.
 */
export type IntakeLane = 'LISTO' | 'SIN_CORREO' | 'EXCLUIDO'

export interface Classification {
  lane: IntakeLane
  reasons: string[]
}

/** Por ahora solo se prospecta en Colombia (DISENO.md, sección 17). */
const TARGET_COUNTRY = 'CO'
const CONTACT_TYPES = new Set(['EMAIL', 'WHATSAPP'])

export function classify(dossier: Dossier, rawEmail: string | null, interactions: CrmInteraction[]): Classification {
  const exclusions: string[] = []
  if (dossier.countryCode !== TARGET_COUNTRY) {
    exclusions.push(dossier.countryCode ? `Fuera de Colombia (${dossier.countryCode})` : 'Sin país registrado')
  }
  if (!dossier.research) exclusions.push('Sin investigación')
  const previousContact = interactions.find((interaction) => CONTACT_TYPES.has(interaction.type))
  if (previousContact) {
    exclusions.push(`Ya contactado por ${previousContact.type === 'EMAIL' ? 'correo' : 'WhatsApp'}`)
  }
  if (exclusions.length > 0) return { lane: 'EXCLUIDO', reasons: exclusions }

  if (!dossier.email) {
    return { lane: 'SIN_CORREO', reasons: [rawEmail?.trim() ? `Correo con formato inválido: ${rawEmail.trim()}` : 'Sin correo'] }
  }
  return { lane: 'LISTO', reasons: dossier.emailKind === 'GENERICO' ? ['Correo genérico'] : [] }
}
