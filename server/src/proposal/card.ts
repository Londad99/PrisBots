import { mainName } from '../agents/deliverabilityQa.js'
import { COLORS, dataUrl, prismondLogo } from './brand.js'
import { initials } from './content.js'
import { box, CHECK_ICON, image, renderPng, text, type Node } from './image.js'
import type { StoredLogo } from './logos.js'

/**
 * Tarjeta del primer mensaje por chat (Instagram y WhatsApp), cuadrada (1080 × 1080), con el logo
 * del negocio arriba, su nota de Google Maps, «Lo que tu propia página haría por ti» con 3 beneficios
 * y el logo de Prismond abajo. No dice «así se vería tu página»: no es una maqueta de su web
 * (DISENO.md §17 sexies). Se probó una versión con un celular y el dueño eligió esta (2026-10-25).
 */

export const CARD_SIZE = 1080

export interface CardContent {
  business: string
  /** Tres beneficios cortos (de 3 a 6 palabras cada uno), sin cifras ni precios. */
  benefits: string[]
  /** Su nota en Google Maps; null si no conviene mostrarla (nota baja o sin datos). */
  googleMaps: { rating: number; reviews: number } | null
}

/** El nombre como se dice al hablar: sin sede, rubro ni emojis. */
export const cardName = (business: string) => mainName(business)

/** «Rancho y Leña» → «RL»: los conectores no cuentan para las iniciales. */
export function cardInitials(business: string): string {
  return initials(cardName(business).split(' ').filter((word) => !/^(y|e|de|del|la|el|las|los|&)$/i.test(word)).join(' '))
}

/** «4,6 · 4.107 reseñas en Google Maps», con números a la colombiana. */
export function ratingLine(googleMaps: { rating: number; reviews: number }): string {
  return `${googleMaps.rating.toLocaleString('es-CO')} · ${googleMaps.reviews.toLocaleString('es-CO')} reseñas en Google Maps`
}

/** Estrella dibujada: la tipografía no trae el carácter ★. */
const STAR_ICON = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.5 1.3 6.6L12 17.2l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8z" fill="#f59e0b"/></svg>',
).toString('base64')}`

function businessLogo(business: string, logo: StoredLogo | null, size: number): Node {
  if (logo) {
    return box(
      { width: size, height: size, borderRadius: size / 5, background: COLORS.white, border: `3px solid ${COLORS.line}`, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
      image(dataUrl(logo.contentType, logo.data), size - 30, size - 30, { borderRadius: size / 7 }),
    )
  }
  return box(
    { width: size, height: size, borderRadius: size / 2, background: COLORS.white, border: `5px solid ${COLORS.brand}`, alignItems: 'center', justifyContent: 'center' },
    text(cardInitials(business), { fontSize: size * 0.38, fontWeight: 800, color: COLORS.brand }),
  )
}

function rating(googleMaps: CardContent['googleMaps'], fontSize: number): Node | null {
  if (!googleMaps) return null
  return box(
    { alignItems: 'center', padding: '10px 22px', borderRadius: 40, background: COLORS.white, border: `2px solid ${COLORS.line}` },
    image(STAR_ICON, fontSize * 1.1, fontSize * 1.1, { marginRight: 10 }),
    text(ratingLine(googleMaps), { fontSize, color: COLORS.text }),
  )
}

function benefit(value: string): Node {
  return box(
    { alignItems: 'center', marginBottom: 16 },
    image(CHECK_ICON, 42, 42, { marginRight: 20 }),
    text(value, { fontSize: 36, color: COLORS.text }),
  )
}

function benefitsBody(content: CardContent, logo: StoredLogo | null): Node {
  const name = cardName(content.business)
  return box(
    { flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '56px 80px 36px', background: COLORS.brandSoft },
    businessLogo(content.business, logo, 220),
    text(name, { fontSize: name.length > 18 ? 58 : 72, fontWeight: 800, color: COLORS.ink, textAlign: 'center', lineHeight: 1.1, marginTop: 30, marginBottom: 18 }),
    rating(content.googleMaps, 28),
    text('Lo que tu propia página haría por ti:', { fontSize: 34, fontWeight: 700, color: COLORS.brandDark, marginTop: 40, marginBottom: 22 }),
    box({ flexDirection: 'column' }, ...content.benefits.slice(0, 3).map(benefit)),
  )
}

export async function renderCard(content: CardContent, logo: StoredLogo | null): Promise<Buffer> {
  const tree = box(
    { width: CARD_SIZE, height: CARD_SIZE, flexDirection: 'column', background: COLORS.white, fontFamily: 'Inter' },
    benefitsBody(content, logo),
    box(
      { height: 140, alignItems: 'center', justifyContent: 'center', borderTop: `6px solid ${COLORS.brand}` },
      image(dataUrl('image/png', await prismondLogo()), 280, 97),
    ),
  )
  return renderPng(tree, CARD_SIZE, CARD_SIZE)
}
