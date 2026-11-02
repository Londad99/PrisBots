import { COLORS, dataUrl, prismondLogo } from './brand.js'
import { box, image, IMAGE_HEIGHT, IMAGE_WIDTH, renderPng, text, type Node } from './image.js'
import { categoryLine, ratingLine, sketchName, STAR_ICON, type SketchContent } from './sketch.js'

/**
 * Seguimiento del día 7 (contenido/seguimiento.md, toque 2): cómo lo ve hoy quien lo busca, con su
 * ficha de Google Maps pero sin página propia. Es una ilustración (lo dice), no una captura, y no
 * lleva el logo de Google. Solo para negocios sin página web. Sin LLM.
 */

const CONTENT_WIDTH = IMAGE_WIDTH - 144

export type GoogleViewContent = Pick<SketchContent, 'business' | 'category' | 'city' | 'googleMaps' | 'food'>

/** Lo que escribiría un cliente: «panadería en Cúcuta», o el nombre si no hay rubro o ciudad. */
export function searchQuery(content: Pick<GoogleViewContent, 'business' | 'category' | 'city'>): string {
  if (content.category && content.city) return `${content.category.toLowerCase()} en ${content.city}`
  return sketchName(content.business).toLowerCase()
}

const SEARCH_ICON = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="${COLORS.muted}" stroke-width="2.4"/><path d="M15.5 15.5L21 21" stroke="${COLORS.muted}" stroke-width="2.4" stroke-linecap="round"/></svg>`,
).toString('base64')}`

function chip(label: string, missing = false): Node {
  return box(
    {
      padding: '12px 24px', borderRadius: 30, marginRight: 14, alignItems: 'center',
      border: missing ? '3px dashed #dc2626' : `2px solid ${COLORS.line}`, background: missing ? '#fef2f2' : COLORS.white,
    },
    text(label, { fontSize: 24, fontWeight: 600, color: missing ? '#b91c1c' : COLORS.brandDark }),
  )
}

function resultCard(content: GoogleViewContent): Node {
  return box(
    { flexDirection: 'column', padding: 36, borderRadius: 28, background: COLORS.white, border: `2px solid ${COLORS.line}` },
    text(sketchName(content.business), { fontSize: 40, fontWeight: 800, color: COLORS.ink }),
    content.googleMaps && box(
      { alignItems: 'center', marginTop: 12 },
      image(STAR_ICON, 28, 28, { marginRight: 8 }),
      text(ratingLine(content.googleMaps), { fontSize: 24, color: COLORS.text }),
    ),
    categoryLine(content) && text(categoryLine(content), { fontSize: 24, color: COLORS.muted, marginTop: 8 }),
    box({ marginTop: 28 }, chip('Llamar'), chip('Cómo llegar'), chip('Sitio web: no tiene', true)),
  )
}

export async function renderGoogleView(content: GoogleViewContent): Promise<Buffer> {
  const what = content.food ? 'tu carta, tus fotos' : 'tus productos, tus fotos'
  // Satori no encoge el texto largo al ancho del padre: el contenido va en una columna de ancho fijo.
  const column = box(
    { width: CONTENT_WIDTH, flexDirection: 'column' },
    text('Así te ve hoy quien te busca en Google', { fontSize: 44, fontWeight: 800, color: COLORS.ink, lineHeight: 1.15 }),
    text('Ilustración de una búsqueda', { fontSize: 24, color: COLORS.muted, marginTop: 10, marginBottom: 44 }),
    box(
      { alignItems: 'center', padding: '22px 30px', borderRadius: 44, background: COLORS.white, border: `2px solid ${COLORS.line}`, marginBottom: 32 },
      image(SEARCH_ICON, 36, 36, { marginRight: 18 }),
      text(searchQuery(content), { fontSize: 30, color: COLORS.text }),
    ),
    resultCard(content),
    box(
      { marginTop: 40, padding: 36, borderRadius: 28, background: COLORS.white, borderLeft: `10px solid ${COLORS.brand}` },
      text(`Con tu propia página, ahí aparecería «Sitio web» con ${what} y tu WhatsApp.`, { fontSize: 32, fontWeight: 600, color: COLORS.ink, lineHeight: 1.35 }),
    ),
  )
  const tree = box(
    { width: IMAGE_WIDTH, height: IMAGE_HEIGHT, flexDirection: 'column', alignItems: 'center', paddingTop: 64, background: COLORS.brandSoft, fontFamily: 'Inter' },
    column,
    image(dataUrl('image/png', await prismondLogo()), 220, 76, { position: 'absolute', bottom: 56, left: (IMAGE_WIDTH - 220) / 2 }),
  )
  return renderPng(tree, IMAGE_WIDTH, IMAGE_HEIGHT)
}
