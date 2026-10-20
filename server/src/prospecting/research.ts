import type { ResearchDraft } from '../agents/researchAnalyst.js'
import type { ServicePackage } from '../packages/packages.js'
import type { LinkKind, ResearchRequest, WebsiteAnalysis } from './crmInvestigation.js'

/** Fase 7b: la ficha que leen los agentes, los controles en código y la investigación que va al CRM. Funciones puras. */

const LINK_LABEL: Record<LinkKind, string> = {
  WEB_PROPIA: 'web propia',
  DOCUMENTO: 'un documento (menú en Drive, PDF o similar), no una web propia',
  ENLACE_BIO: 'una página de enlaces (Linktree o similar), no una web propia',
  RED_SOCIAL: 'su perfil en redes sociales, no una web propia',
  WHATSAPP: 'un enlace a WhatsApp, no una web propia',
  PLATAFORMA: 'su página en una plataforma de pedidos o un directorio, no una web propia',
}

const MAX_FIELD = 5000

/** Lo que encontró «Investigar» del CRM, como sección de la ficha. */
export function analysisSection(analysis: WebsiteAnalysis): string {
  const lines = ['### Análisis del enlace (CRM)', '- El negocio está en Google Maps: de ahí lo importó el equipo.']
  if (!analysis.requestedUrl) {
    lines.push('- Google Maps no tiene ningún enlace para este negocio: no tiene web propia.')
  } else {
    lines.push(`- El enlace que tiene como web (${analysis.requestedUrl}) es ${LINK_LABEL[analysis.linkKind ?? 'WEB_PROPIA']}.`)
  }
  if (analysis.linkKind === 'WEB_PROPIA') {
    lines.push(`- La web ${analysis.reachable ? 'abre' : 'no abre'}.`)
    if (analysis.performanceScore !== null) lines.push(`- Velocidad en móvil: ${analysis.performanceScore}/100.`)
    if (analysis.platform && analysis.platform !== 'DESCONOCIDA') lines.push(`- Hecha con ${analysis.platform.toLowerCase()}.`)
  }
  const found = Object.entries(analysis.found)
    .filter(([key, value]) => key !== 'bySearch' && typeof value === 'string' && value)
    .map(([key, value]) => `${key}: ${String(value)}`)
  if (found.length > 0) {
    lines.push(`- Datos encontrados${analysis.found.bySearch ? ' (algunos buscando el negocio en internet)' : ''}: ${found.join(' · ')}.`)
  }
  for (const finding of analysis.findings) lines.push(`- Hallazgo (${finding.severity.toLowerCase()}): ${finding.message}`)
  lines.push(`- Nivel de oportunidad que calculó el CRM: ${analysis.opportunityLevel}.`)
  return lines.join('\n')
}

const URL_PATTERN = /(https?:\/\/|www\.)[^\s,;)»]+/gi
/** Está en Google Maps (de ahí salió): decir que no aparece en Google es falso. */
const NOT_ON_GOOGLE = /no (aparece|est[aá]|figura|sale)[^.\n]{0,30}(en )?google/i
/** «Solo» exagera: casi siempre tiene también el local o el teléfono (igual que en los mensajes). */
const ONLY = /(?<![\p{L}])(solo|sólo|únicamente|unicamente|nada más)(?![\p{L}])/iu

/** Lo que se revisa sin IA: enlaces inventados, la web, el paquete y el largo de los campos. */
export function codeChecks(draft: ResearchDraft, ficha: string, analysis: WebsiteAnalysis, packages: ServicePackage[]): string[] {
  const problems: string[] = []
  const texts = [draft.fortalezasWeb, draft.debilidadesWeb, draft.notasCanales, draft.problemas, draft.oportunidades, draft.solucion, draft.observaciones]
  const fichaLower = ficha.toLowerCase()
  for (const url of texts.flatMap((text) => text?.match(URL_PATTERN) ?? [])) {
    if (!fichaLower.includes(url.toLowerCase().replace(/[.]+$/, ''))) problems.push(`El enlace ${url} no está en la ficha: quítalo.`)
  }
  if (texts.some((text) => text && NOT_ON_GOOGLE.test(text))) {
    problems.push('Está en Google Maps (de ahí salió): no digas que no aparece en Google; di que no tiene web propia o un perfil completo.')
  }
  if (texts.some((text) => text && ONLY.test(text))) problems.push('Quita «solo» / «únicamente»: casi siempre vende también en el local o por teléfono.')
  const ownWebsite = analysis.linkKind === 'WEB_PROPIA' && Boolean(analysis.requestedUrl)
  if (draft.tieneWeb === true && !ownWebsite) problems.push('«tieneWeb» debe ser false: su enlace no es una web propia.')
  if (!ownWebsite && (draft.fortalezasWeb || draft.debilidadesWeb)) problems.push('Sin web propia, fortalezasWeb y debilidadesWeb van en null.')
  if (!packages.some((pack) => pack.id === draft.paquete)) {
    problems.push(`El paquete «${draft.paquete}» no existe. Usa uno de: ${packages.map((pack) => pack.id).join(', ')}.`)
  }
  for (const text of texts) {
    if (text && text.length > MAX_FIELD) problems.push('Hay un campo demasiado largo: máximo 4 viñetas cortas.')
  }
  return problems
}

const clean = (text: string | null) => (text?.trim() ? text.trim().slice(0, MAX_FIELD) : null)

export function toResearchRequest(draft: ResearchDraft, analysis: WebsiteAnalysis): ResearchRequest {
  const ownWebsite = analysis.linkKind === 'WEB_PROPIA' && Boolean(analysis.requestedUrl)
  return {
    hasWebsite: ownWebsite,
    websiteUrl: ownWebsite ? (analysis.finalUrl ?? analysis.requestedUrl) : null,
    websiteStrengths: ownWebsite ? clean(draft.fortalezasWeb) : null,
    websiteWeaknesses: ownWebsite ? clean(draft.debilidadesWeb) : null,
    orderChannels: [...new Set(draft.canales)],
    orderChannelNotes: clean(draft.notasCanales),
    problems: clean(draft.problemas),
    opportunities: clean(draft.oportunidades),
    suggestedSolution: clean(draft.solucion),
    observations: clean(['Investigado por el bot prospector de PrisBots.', draft.observaciones].filter(Boolean).join('\n')),
    opportunityLevel: draft.nivel,
    researchedAt: null,
  }
}
