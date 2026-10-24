import type { Dossier, DossierResearch, GoogleMapsLevel } from '../intake/dossier.js'
import { colombianMobile } from '../prioritization/rules.js'
import { ORDER_CHANNEL_LABEL, yesNo } from './labels.js'

/**
 * Ficha de un negocio en Markdown, para los agentes.
 * Omite lo vacío y no incluye correo ni teléfonos (no hacen falta para
 * elegir el paquete ni redactar, y así no salen hacia Groq).
 */
export function toMarkdownDossier(dossier: Dossier): string {
  const sections = [
    `## ${dossier.businessName} (#${dossier.id})`,
    inline([
      ['Rubro', dossier.category],
      ['Ciudad', dossier.city],
      ['Prioridad', dossier.priority?.toLowerCase() ?? null],
    ]),
    contactSection(dossier),
    presenceSection(dossier),
    block('Descripción', dossier.description),
    dossier.research ? researchSection(dossier.research) : '### Investigación\nSin investigación.',
    block('Notas internas', dossier.notes),
  ]
  return sections.filter(Boolean).join('\n\n')
}

function contactSection(dossier: Dossier): string {
  const person = dossier.contactName
    ? `${dossier.contactName}${dossier.contactPosition ? ` (${dossier.contactPosition})` : ''}`
    : null
  return list('Contacto', [
    ['Persona', person ?? 'sin nombre'],
    ['Correo', dossier.emailKind === 'GENERICO' ? 'buzón genérico' : dossier.emailKind === 'PERSONAL' ? 'personal' : 'no tiene'],
    ['WhatsApp', dossier.whatsapp ? 'sí' : colombianMobile(dossier.phone) ? 'no registrado, pero tiene teléfono móvil' : 'no'],
  ])
}

function presenceSection(dossier: Dossier): string {
  const { instagram, facebook, tiktok, linkedin } = dossier.socials
  return list('Presencia digital', [
    // "no registrada" hacía que el redactor escribiera "no tienes página web registrada".
    ['Web propia', dossier.website ?? 'no tiene'],
    ['Google Maps', googleMapsLine(dossier)],
    ['Instagram', instagram],
    ['Facebook', facebook],
    ['TikTok', tiktok],
    ['LinkedIn', linkedin],
  ])
}

/** La nota de Google Maps y qué hacer con ella: la decide el código, no el modelo. */
const MAPS_GUIDANCE: Record<GoogleMapsLevel, string> = {
  FUERTE: 'Ya le va bien en Google Maps: no le ofrezcas visibilidad ni su perfil de Maps. Tiene la confianza del público; su página ayuda a que quien lo encuentra (en Google, en Instagram o por recomendación) vea la carta, las fotos y cómo llegar, y termine yendo o pidiendo.',
  EN_CAMINO: 'Va bien encaminado en Google Maps (buena nota, pocas reseñas): reconoce su buena nota y ofrécele crecer en reseñas para que los clientes contentos vuelvan y traigan a otros a la página.',
  BAJO: 'Pocas reseñas en Google Maps: hay margen para que lo encuentren más.',
  NOTA_BAJA: 'No menciones su calificación ni sus reseñas: abrir con una nota baja no ayuda.',
}

function googleMapsLine(dossier: Dossier): string | null {
  const { rating, reviews, level } = dossier.googleMaps
  if (rating === null || level === null) return null
  const stats = `${rating} estrellas${reviews !== null ? `, ${reviews} reseñas` : ''}`
  return `${stats}. ${MAPS_GUIDANCE[level]}`
}

function researchSection(research: DossierResearch): string {
  const header = [
    `### Investigación`,
    inline([
      ['Oportunidad', research.opportunityLevel.toLowerCase()],
      ['Fecha', research.researchedAt],
      ['Por', research.researcher],
    ]),
    list(null, [
      ['¿Tiene web?', yesNo(research.hasWebsite)],
      ['Web revisada', research.websiteUrl],
      ['Recibe', research.orderChannels.map((channel) => ORDER_CHANNEL_LABEL[channel]).join(', ') || null],
      ['Cómo los recibe', research.orderChannelNotes],
    ]),
  ]
  const details = [
    block('Puntos fuertes de la web', research.websiteStrengths, 4),
    block('Puntos débiles de la web', research.websiteWeaknesses, 4),
    block('Problemas', research.problems, 4),
    block('Oportunidades', research.opportunities, 4),
    block('Solución sugerida por el operador', research.suggestedSolution, 4),
    block('Observaciones', research.observations, 4),
  ]
  return [...header, ...details].filter(Boolean).join('\n\n')
}

type Field = [label: string, value: string | null]

function inline(fields: Field[]): string {
  return fields
    .filter(([, value]) => value)
    .map(([label, value]) => `**${label}:** ${value}`)
    .join(' · ')
}

function list(title: string | null, fields: Field[]): string {
  const lines = fields.filter(([, value]) => value).map(([label, value]) => `- ${label}: ${value}`)
  if (lines.length === 0) return ''
  return title ? `### ${title}\n${lines.join('\n')}` : lines.join('\n')
}

function block(title: string, text: string | null, level = 3): string {
  return text ? `${'#'.repeat(level)} ${title}\n${text}` : ''
}
