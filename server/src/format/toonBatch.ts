import { encode } from '@toon-format/toon'
import type { Dossier } from '../intake/dossier.js'
import { ORDER_CHANNEL_LABEL, yesNo } from './labels.js'

/**
 * Lote de negocios en TOON: una cabecera con los campos y una fila por negocio.
 * Solo columnas cortas y uniformes; el texto largo va en la ficha Markdown.
 * Sin correos ni teléfonos: los agentes no los necesitan y así no salen hacia Groq.
 */
export function toBatchRows(dossiers: Dossier[]) {
  return dossiers.map((dossier) => ({
    id: dossier.id,
    negocio: dossier.businessName,
    rubro: dossier.category,
    ciudad: dossier.city,
    prioridad: dossier.priority,
    oportunidad: dossier.research?.opportunityLevel ?? null,
    tieneWeb: yesNo(dossier.research?.hasWebsite ?? (dossier.website ? true : null)),
    canales: dossier.research?.orderChannels.map((channel) => ORDER_CHANNEL_LABEL[channel]).join(' ') || null,
    correo: dossier.emailKind === 'GENERICO' ? 'genérico' : dossier.emailKind === 'PERSONAL' ? 'personal' : null,
    redes: socialNetworks(dossier).join(' ') || null,
    contacto: dossier.contactName ? 'sí' : 'no',
  }))
}

export function toToonBatch(dossiers: Dossier[]): string {
  return encode({ lote: toBatchRows(dossiers) })
}

export function socialNetworks(dossier: Dossier): string[] {
  const { instagram, facebook, tiktok, linkedin } = dossier.socials
  return [
    instagram && 'instagram',
    facebook && 'facebook',
    tiktok && 'tiktok',
    linkedin && 'linkedin',
  ].filter((network): network is string => Boolean(network))
}
