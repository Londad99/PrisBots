import type { DraftRecord } from '../db/drafts.js'
import type { Dossier } from '../intake/dossier.js'
import { chooseChannel, colombianMobile } from '../prioritization/rules.js'

/** A quién y por dónde se envía. Se guarda en el borrador y nunca sale hacia los LLM. */
export function recipientFor(dossier: Dossier): { channel: DraftRecord['channel']; recipient: string } | null {
  const channel = chooseChannel(dossier)
  if (channel === 'EMAIL' && dossier.email) return { channel, recipient: dossier.email }
  if (channel === 'WHATSAPP') {
    const mobile = colombianMobile(dossier.whatsapp) ?? colombianMobile(dossier.phone)
    if (mobile) return { channel, recipient: mobile }
  }
  if (channel === 'INSTAGRAM' && dossier.socials.instagramHandle) return { channel, recipient: dossier.socials.instagramHandle }
  return null
}

/** Enlaces para el envío asistido: WhatsApp con el texto ya escrito; Instagram, el perfil. */
export function assistedLink(draft: Pick<DraftRecord, 'channel' | 'recipient' | 'body'>): string | null {
  if (draft.channel === 'WHATSAPP') return `https://wa.me/${draft.recipient}?text=${encodeURIComponent(draft.body ?? '')}`
  if (draft.channel === 'INSTAGRAM') return `https://www.instagram.com/${draft.recipient}/`
  return null
}
