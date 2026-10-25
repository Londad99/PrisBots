import { getDraft, type DraftRecord } from '../db/drafts.js'
import type { Dossier } from '../intake/dossier.js'
import { loadDossier } from '../intake/dossierLoader.js'
import { isFoodBusiness } from '../prioritization/rules.js'
import { renderCard, type CardContent } from './card.js'
import { ProposalError } from './forDraft.js'
import { getLogo } from './logos.js'

/**
 * La tarjeta de un mensaje: solo en el primer mensaje por chat y solo si el negocio tiene logo
 * (con las iniciales pierde el efecto; DISENO.md §17 novodecies). Sin LLM: los beneficios salen
 * del ángulo que eligió el redactor.
 */

type Benefits = [string, string, string]

/** Tres beneficios por ángulo, con la palabra de su rubro («carta» o «productos»). */
export function benefitsFor(angleId: string | undefined, food: boolean): Benefits {
  const catalog = food ? 'Tu carta y tus fotos a un clic' : 'Tus productos y fotos a un clic'
  const ordersWord = food ? 'Pedidos y reservas' : 'Pedidos'
  const byAngle: Record<string, Benefits> = {
    vitrina: [catalog, 'Cómo llegar, siempre a mano', `${ordersWord} por WhatsApp`],
    empleado: ['Muestra tu negocio a toda hora', catalog, `${ordersWord} sin esperas`],
    busqueda: ['Te encuentran por lo que vendes', catalog, 'Cómo llegar antes de ir'],
    pedidos: ['Pedidos directo a tu WhatsApp', catalog, 'Cómo llegar, siempre a mano'],
    clientes: ['Más reseñas de clientes contentos', 'Clientes que vuelven y te recomiendan', catalog],
  }
  return byAngle[angleId ?? ''] ?? byAngle.vitrina ?? [catalog, 'Cómo llegar, siempre a mano', `${ordersWord} por WhatsApp`]
}

/** Su nota de Google Maps solo si conviene mostrarla: nunca una nota baja. */
export function ratingForCard(dossier: Pick<Dossier, 'googleMaps'>): CardContent['googleMaps'] {
  const { rating, reviews, level } = dossier.googleMaps
  if (rating === null || reviews === null || level === null || level === 'NOTA_BAJA') return null
  return { rating, reviews }
}

export function hasCard(draft: Pick<DraftRecord, 'channel' | 'touch' | 'kind'>): boolean {
  return draft.channel !== 'EMAIL' && draft.touch === 0 && draft.kind === 'CONTACTO'
}

/** La ficha cambia poco y cada tarjeta la pediría al CRM: se recuerda mientras PrisBots esté encendido. */
const dossiers = new Map<number, Promise<Dossier>>()
function dossierFor(leadId: number): Promise<Dossier> {
  let pending = dossiers.get(leadId)
  if (!pending) {
    pending = loadDossier(leadId)
    pending.catch(() => dossiers.delete(leadId))
    dossiers.set(leadId, pending)
  }
  return pending
}

export async function cardForDraft(draftId: number): Promise<{ png: Buffer; business: string }> {
  const draft = getDraft(draftId)
  if (!draft) throw new ProposalError('El mensaje no existe.')
  if (!hasCard(draft)) throw new ProposalError('La tarjeta solo va en el primer mensaje por Instagram o WhatsApp.')
  const logo = await getLogo(draft.leadId)
  if (!logo) throw new ProposalError('Sube el logo del negocio para generar su tarjeta.')
  const dossier = await dossierFor(draft.leadId)
  const content: CardContent = {
    business: draft.business,
    benefits: benefitsFor(draft.strategy?.angleId, isFoodBusiness(dossier)),
    googleMaps: ratingForCard(dossier),
  }
  return { png: await renderCard(content, logo), business: draft.business }
}
