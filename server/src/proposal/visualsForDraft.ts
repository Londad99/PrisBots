import { getDraft, type DraftRecord } from '../db/drafts.js'
import { brandColors } from '../demos/logoColors.js'
import type { Dossier } from '../intake/dossier.js'
import { loadDossier } from '../intake/dossierLoader.js'
import { isFoodBusiness } from '../prioritization/rules.js'
import { ProposalError } from './forDraft.js'
import { renderGoogleView } from './googleView.js'
import { getLogo, type StoredLogo } from './logos.js'
import { renderSketch, type SketchContent } from './sketch.js'

/**
 * Las imágenes de un mensaje por chat (decisiones del 2026-11-01), sin LLM:
 * - el boceto de su página, en la respuesta a quien contestó;
 * - cómo lo ve hoy quien lo busca, en el toque del día 7, si no tiene página propia.
 * El primer mensaje y los demás toques van sin imagen.
 */

const GOOGLE_VIEW_TOUCH = 2

export function hasSketch(draft: Pick<DraftRecord, 'channel' | 'kind'>): boolean {
  return draft.channel !== 'EMAIL' && draft.kind === 'RESPUESTA'
}

export function hasGoogleView(draft: Pick<DraftRecord, 'channel' | 'kind' | 'touch'>): boolean {
  return draft.channel !== 'EMAIL' && draft.kind === 'CONTACTO' && draft.touch === GOOGLE_VIEW_TOUCH
}

/** Su nota de Google Maps solo si conviene mostrarla: nunca una nota baja. */
export function ratingToShow(dossier: Pick<Dossier, 'googleMaps'>): SketchContent['googleMaps'] {
  const { rating, reviews, level } = dossier.googleMaps
  if (rating === null || reviews === null || level === null || level === 'NOTA_BAJA') return null
  return { rating, reviews }
}

/** Tiene página propia: la ficha del CRM o la investigación lo dicen. */
export function hasOwnWebsite(dossier: Pick<Dossier, 'website' | 'research'>): boolean {
  return Boolean(dossier.website) || dossier.research?.hasWebsite === true
}

export function sketchContent(dossier: Dossier, logo: StoredLogo | null): SketchContent {
  return {
    business: dossier.businessName,
    category: dossier.category,
    city: dossier.city,
    googleMaps: ratingToShow(dossier),
    food: isFoodBusiness(dossier),
    // Los colores salen de un PNG; con un JPG (o sin logo) quedan los de Prismond.
    colors: logo?.contentType === 'image/png' ? brandColors(logo.data) : [],
  }
}

/** La ficha cambia poco y cada imagen la pediría al CRM: se recuerda mientras PrisBots esté encendido. */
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

function draftOrFail(draftId: number): DraftRecord {
  const draft = getDraft(draftId)
  if (!draft) throw new ProposalError('El mensaje no existe.')
  return draft
}

export async function sketchForDraft(draftId: number): Promise<{ png: Buffer; business: string }> {
  const draft = draftOrFail(draftId)
  if (!hasSketch(draft)) throw new ProposalError('El boceto va en la respuesta por Instagram o WhatsApp.')
  const logo = await getLogo(draft.leadId)
  const content = sketchContent(await dossierFor(draft.leadId), logo)
  return { png: await renderSketch(content, logo), business: draft.business }
}

export async function googleViewForDraft(draftId: number): Promise<{ png: Buffer; business: string }> {
  const draft = draftOrFail(draftId)
  if (!hasGoogleView(draft)) throw new ProposalError('Esta imagen va en el seguimiento del día 7 por Instagram o WhatsApp.')
  const dossier = await dossierFor(draft.leadId)
  if (hasOwnWebsite(dossier)) throw new ProposalError('Ya tiene página propia: el seguimiento va sin imagen.')
  return { png: await renderGoogleView(sketchContent(dossier, null)), business: draft.business }
}
