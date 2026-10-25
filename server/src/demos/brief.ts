import type { Dossier } from '../intake/dossier.js'

/**
 * DEMO.md: lo que OpenCode lee para adaptar la landing del kit a un negocio. Solo datos de la
 * ficha (nada de sus redes por dentro) y reglas claras de qué no inventar.
 */

/** «Casa Tinto Galería-Café» → demo-casa-tinto-galeria-cafe */
export function demoSlug(business: string): string {
  const slug = business.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase()
  return `demo-${slug.slice(0, 40).replace(/-$/, '') || 'negocio'}`
}

function businessFacts(dossier: Dossier): string[] {
  const { rating, reviews } = dossier.googleMaps
  return [
    `Nombre: ${dossier.businessName}`,
    dossier.category ? `Rubro: ${dossier.category}` : null,
    dossier.city ? `Ciudad: ${dossier.city}` : null,
    dossier.address ? `Dirección: ${dossier.address}` : null,
    rating !== null && reviews !== null && dossier.googleMaps.level !== 'NOTA_BAJA' ? `Google Maps: ${rating} estrellas con ${reviews} reseñas` : null,
    dossier.socials.instagramHandle ? `Instagram: @${dossier.socials.instagramHandle}` : null,
    dossier.description ? `Lo que dice su ficha: ${dossier.description}` : null,
  ].filter((fact): fact is string => Boolean(fact))
}

export interface BriefInput {
  dossier: Dossier
  colors: string[]
  logoFile: string | null
  preset: string | null
}

export function demoBrief({ dossier, colors, logoFile, preset }: BriefInput): string {
  const [primary, secondary] = colors
  return `# Demo para ${dossier.businessName}

Esta carpeta la creó PrisBots con prismond-kit (starter \`landing\`${preset ? `, preset \`${preset}\`` : ''}). Es una **demo** para mostrarle al negocio en la consulta, compartiendo pantalla: no es el sitio final ni se publica.

## Datos del negocio
${businessFacts(dossier).map((fact) => `- ${fact}`).join('\n')}

## Marca
${logoFile ? `- Logo: \`${logoFile}\`. Úsalo en el encabezado y en el pie en lugar del isotipo del kit (\`src/brand/logo-mark.svg\`).` : '- No hay logo: usa el nombre del negocio en texto en el encabezado.'}
${primary ? `- Color principal: \`${primary}\` → \`--color-brand\` en \`src/brand/theme.css\` (y \`--color-brand-hover\` un poco más oscuro, \`--color-brand-soft\` muy claro).` : '- Sin colores elegidos: deja los del preset.'}
${secondary ? `- Color secundario: \`${secondary}\`, para acentos (por ejemplo, la franja oscura o los íconos), si combina.` : ''}
- Respeta el contraste mínimo que explica el comentario de \`theme.css\` (WCAG AA). Si un color de la marca no lo cumple como texto, úsalo solo en fondos y botones.

## Qué hacer, en orden
1. Lee \`AGENTS.md\` y \`README.md\` de esta carpeta, y sigue sus reglas.
2. \`src/data/site.ts\`: el nombre del negocio. Deja el correo y el WhatsApp de ejemplo: es una demo.
3. \`src/i18n/locales/es.ts\`: adapta los textos al negocio (nombre, ciudad, lo que vende). Si no sabes su carta o sus productos, usa ejemplos típicos de su rubro y márcalos como ejemplo en el texto («Plato de ejemplo»).
4. **No inventes** premios, años de historia, cifras, nombres de personas ni opiniones de clientes. Para las opiniones, pon textos de ejemplo claramente marcados.
5. Fotos: usa las que trae el kit (Unsplash, con sus créditos). No descargues fotos de sus redes ni de Google.
6. Agrega en el pie, discreto: «Demo preparada por Prismond».
7. El inglés (\`en.ts\`) puede quedar como está, siempre que compile.
8. Verifica con \`npm run build\` y corrige hasta que pase. Las dependencias ya están instaladas.
9. No hagas commits ni push, no despliegues y no toques nada fuera de esta carpeta.
10. Al terminar, escribe \`DEMO-LISTA.md\` con: qué cambiaste (en 5 líneas como mucho) y qué quedó de ejemplo.
`
}
