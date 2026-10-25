import { loadConsultationGuide } from '../content/content.js'
import { sentThread } from '../db/drafts.js'
import { latestInterestedReply } from '../db/inbox.js'
import { getLeadState, listLeadStates, type LeadStage } from '../db/leadState.js'
import type { Dossier } from '../intake/dossier.js'
import { loadDossier } from '../intake/dossierLoader.js'
import { loadPackages } from '../packages/packages.js'
import { getLogo } from '../proposal/logos.js'

/**
 * «Preparar consulta»: la guía de contenido/consulta.md para su paquete, con lo que ya sabemos
 * del negocio, para preguntar solo lo que falta. Sin LLM.
 */

/** Quien aceptó o va a aceptar la consulta: respondió con interés o ya tiene la propuesta. */
const CONSULTATION_STAGES: LeadStage[] = ['POR_RESPONDER', 'RESPONDIO']

export interface ConsultationSummary {
  leadId: number
  business: string
}

export interface Consultation {
  business: string
  packageName: string | null
  known: string[]
  theirMessage: string | null
  guide: string
}

export function consultationCandidates(): ConsultationSummary[] {
  return listLeadStates()
    .filter((state) => CONSULTATION_STAGES.includes(state.stage))
    .map((state) => ({ leadId: state.leadId, business: state.businessName }))
}

/** Las secciones «… — Paquete X» solo salen para su paquete; las demás, siempre. */
export function guideFor(markdown: string, packageName: string | null): string {
  const shortName = packageName?.replace(/^Paquete\s+/i, '').toLowerCase() ?? null
  const [intro = '', ...sections] = markdown.split(/\n(?=## )/)
  const kept = sections.filter((section) => {
    const title = section.split('\n', 1)[0] ?? ''
    const [, scope] = title.split(' — ')
    return !scope || (shortName !== null && scope.trim().toLowerCase() === shortName)
  })
  // La introducción explica cómo se edita la guía: en la consulta no hace falta.
  return kept.join('\n').trim() || intro.trim()
}

/** Lo que ya sabemos, en frases cortas: así no se le pregunta lo que ya está en su ficha. */
export function knownFacts(dossier: Dossier, hasLogo: boolean): string[] {
  const { rating, reviews } = dossier.googleMaps
  return [
    [dossier.category, dossier.city].filter(Boolean).join(' · ') || null,
    rating !== null ? `Google Maps: ${rating.toLocaleString('es-CO')} estrellas${reviews !== null ? ` con ${reviews.toLocaleString('es-CO')} reseñas` : ''}` : null,
    dossier.website ? `Web: ${dossier.website}` : 'Sin web propia',
    dossier.socials.instagramHandle ? `Instagram: @${dossier.socials.instagramHandle}` : null,
    dossier.socials.facebook ? 'Tiene Facebook' : null,
    dossier.address ? `Dirección: ${dossier.address}` : null,
    dossier.contactName ? `Contacto: ${dossier.contactName}${dossier.contactPosition ? ` (${dossier.contactPosition})` : ''}` : null,
    hasLogo ? 'Ya tenemos su logo en PrisBots' : 'Falta su logo',
    dossier.research?.problems ? `Lo que vimos: ${dossier.research.problems.replace(/\s*\n\s*/g, ' ')}` : null,
  ].filter((fact): fact is string => Boolean(fact))
}

export async function consultationFor(leadId: number): Promise<Consultation | null> {
  const state = getLeadState(leadId)
  if (!state) return null
  const first = sentThread(leadId)[0]
  const [dossier, packages, guide, logo] = await Promise.all([loadDossier(leadId), loadPackages(), loadConsultationGuide(), getLogo(leadId)])
  const packageName = packages.find((pack) => pack.id === first?.packageId)?.name ?? null
  const reply = latestInterestedReply(leadId)
  return {
    business: state.businessName,
    packageName,
    known: knownFacts(dossier, logo !== null),
    theirMessage: reply ? (reply.body ?? reply.summary) : null,
    guide: guideFor(guide, packageName),
  }
}
