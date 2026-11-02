import { mainName } from '../agents/deliverabilityQa.js'
import { COLORS, dataUrl, prismondLogo } from './brand.js'
import { initials } from './content.js'
import { box, image, IMAGE_HEIGHT, IMAGE_WIDTH, renderPng, text, type Node } from './image.js'
import type { StoredLogo } from './logos.js'

/**
 * Boceto de su página en un celular (decisión del 2026-11-01): se manda cuando el negocio responde
 * (o lo pide en la alternativa B). Lleva su nombre, su logo, los colores del logo, el rubro, la
 * ciudad y su nota de Google, y dice «Boceto»: no es su página terminada. Sin LLM.
 * Reemplaza la tarjeta del primer mensaje, que ya no lleva imagen.
 */

export interface SketchContent {
  business: string
  /** Rubro como lo dice Google («Panadería»); null = genérico. */
  category: string | null
  city: string | null
  /** Su nota en Google Maps; null si no conviene mostrarla (nota baja o sin datos). */
  googleMaps: { rating: number; reviews: number } | null
  /** Restaurante, café, panadería…: «la carta»; si no, «los productos». */
  food: boolean
  /** Colores del logo (el primero manda); vacío = los de Prismond. */
  colors: string[]
}

/** El nombre como se dice al hablar: sin sede, rubro ni emojis. */
export const sketchName = (business: string) => mainName(business)

/** «Rancho y Leña» → «RL»: los conectores no cuentan para las iniciales. */
export function sketchInitials(business: string): string {
  return initials(sketchName(business).split(' ').filter((word) => !/^(y|e|de|del|la|el|las|los|&)$/i.test(word)).join(' '))
}

/** «4,6 · 4.107 reseñas en Google», con números a la colombiana. */
export function ratingLine(googleMaps: { rating: number; reviews: number }): string {
  return `${googleMaps.rating.toLocaleString('es-CO')} · ${googleMaps.reviews.toLocaleString('es-CO')} reseñas en Google`
}

/** «Panadería · Cúcuta», sin las partes que falten. */
export function categoryLine(content: Pick<SketchContent, 'category' | 'city'>): string {
  return [content.category, content.city].filter(Boolean).join(' · ')
}

/** Sobre un color claro (amarillo, crema) el texto blanco no se lee: va oscuro. */
export function textOn(color: string): string {
  const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16) / 255)
  const luminance = 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0)
  return luminance > 0.6 ? COLORS.ink : COLORS.white
}

/** Estrella dibujada: la tipografía no trae el carácter ★. */
export const STAR_ICON = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.5 1.3 6.6L12 17.2l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8z" fill="#f59e0b"/></svg>',
).toString('base64')}`

const PHONE_WIDTH = 560
const PHONE_HEIGHT = 960

export function businessLogo(business: string, logo: StoredLogo | null, size: number, color: string): Node {
  if (logo) {
    return box(
      { width: size, height: size, borderRadius: size / 5, background: COLORS.white, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
      image(dataUrl(logo.contentType, logo.data), size - 16, size - 16, { borderRadius: size / 7 }),
    )
  }
  return box(
    { width: size, height: size, borderRadius: size / 2, background: COLORS.white, alignItems: 'center', justifyContent: 'center' },
    text(sketchInitials(business), { fontSize: size * 0.38, fontWeight: 800, color }),
  )
}

function pageButton(label: string, style: Record<string, string | number>): Node {
  return box(
    { height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 14, ...style },
    text(label, { fontSize: 24, fontWeight: 700, color: style.color ?? COLORS.white }),
  )
}

function screen(content: SketchContent, logo: StoredLogo | null): Node {
  const main = content.colors[0] ?? COLORS.brand
  const accent = content.colors[1] ?? main
  const name = sketchName(content.business)
  return box(
    { flex: 1, flexDirection: 'column', background: COLORS.white, borderRadius: 46, overflow: 'hidden' },
    box(
      { flexDirection: 'column', alignItems: 'center', padding: '56px 28px 34px', background: main },
      businessLogo(content.business, logo, 130, main),
      text(name, { fontSize: name.length > 18 ? 34 : 42, fontWeight: 800, color: textOn(main), textAlign: 'center', lineHeight: 1.1, marginTop: 20 }),
      categoryLine(content) && text(categoryLine(content), { fontSize: 22, color: textOn(main), marginTop: 8 }),
    ),
    box(
      { flexDirection: 'column', padding: '26px 30px', flex: 1 },
      content.googleMaps && box(
        { alignItems: 'center', justifyContent: 'center', marginBottom: 22 },
        image(STAR_ICON, 26, 26, { marginRight: 8 }),
        text(ratingLine(content.googleMaps), { fontSize: 20, color: COLORS.text }),
      ),
      pageButton(content.food ? 'Ver la carta' : 'Ver los productos', { background: main, color: textOn(main) }),
      pageButton('Pedir por WhatsApp', { background: COLORS.success }),
      pageButton('Cómo llegar', { background: COLORS.white, border: `3px solid ${accent}`, color: COLORS.ink }),
      text('Fotos', { fontSize: 20, fontWeight: 700, color: COLORS.ink, marginTop: 8, marginBottom: 10 }),
      box(
        { justifyContent: 'space-between' },
        ...[0, 1, 2].map(() => box({ width: 140, height: 120, borderRadius: 16, background: COLORS.line })),
      ),
      text('Horario · Ubicación · Redes', { fontSize: 18, color: COLORS.muted, marginTop: 18, justifyContent: 'center' }),
    ),
  )
}

export async function renderSketch(content: SketchContent, logo: StoredLogo | null): Promise<Buffer> {
  const tree = box(
    { width: IMAGE_WIDTH, height: IMAGE_HEIGHT, flexDirection: 'column', alignItems: 'center', background: COLORS.brandSoft, fontFamily: 'Inter' },
    box(
      { alignItems: 'center', marginTop: 44, marginBottom: 28 },
      box(
        { padding: '8px 20px', borderRadius: 24, background: COLORS.brand, marginRight: 16 },
        text('BOCETO', { fontSize: 24, fontWeight: 800, letterSpacing: 3, color: COLORS.white }),
      ),
      text(`Así podría verse la página de ${sketchName(content.business)}`, { fontSize: 28, fontWeight: 600, color: COLORS.ink }),
    ),
    box(
      { width: PHONE_WIDTH, height: PHONE_HEIGHT, padding: 16, borderRadius: 62, background: COLORS.ink, flexDirection: 'column' },
      screen(content, logo),
    ),
    box({ flex: 1, alignItems: 'center' }, image(dataUrl('image/png', await prismondLogo()), 220, 76)),
  )
  return renderPng(tree, IMAGE_WIDTH, IMAGE_HEIGHT)
}
