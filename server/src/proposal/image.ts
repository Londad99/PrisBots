import { Resvg } from '@resvg/resvg-js'
import satori from 'satori'
import { COLORS, dataUrl, interFonts, prismondLogo } from './brand.js'
import { initials, type PriceLine, type ProposalContent } from './content.js'
import type { StoredLogo } from './logos.js'

/**
 * Imagen de la propuesta para WhatsApp e Instagram: 1080 × 1350 (vertical, se ve completa en el celular).
 * Va lo esencial para entenderla de un vistazo; el detalle («Qué recibes») va en el PDF.
 * Se dibuja en el equipo con Satori (HTML/CSS → SVG) y Resvg (SVG → PNG). Sin servicios externos.
 */

export const IMAGE_WIDTH = 1080
export const IMAGE_HEIGHT = 1350

export type Style = Record<string, string | number>
export interface Node {
  type: string
  props: { style?: Style; children?: Array<Node | string> | Node | string; src?: string; width?: number; height?: number }
}

/** Atajo para un div con flexbox (Satori exige display:flex cuando hay varios hijos). */
export function box(style: Style, ...children: Array<Node | string | null | false>): Node {
  return { type: 'div', props: { style: { display: 'flex', ...style }, children: children.filter((child): child is Node | string => Boolean(child)) } }
}

export function text(value: string, style: Style): Node {
  return { type: 'div', props: { style: { display: 'flex', ...style }, children: value } }
}

export function image(src: string, width: number, height: number, style: Style = {}): Node {
  return { type: 'img', props: { src, width, height, style: { objectFit: 'contain', ...style } } }
}

function sectionTitle(value: string): Node {
  return text(value.toUpperCase(), { fontSize: 22, fontWeight: 700, letterSpacing: 2, color: COLORS.brand, marginBottom: 14 })
}

/** Ícono de check dibujado: la tipografía no trae el carácter ✓. */
export const CHECK_ICON = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="${COLORS.success}"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
).toString('base64')}`

function bullet(value: string, mark: 'dot' | 'check'): Node {
  const icon = mark === 'check'
    ? image(CHECK_ICON, 30, 30, { marginTop: 4 })
    : box({ width: 12, height: 12, borderRadius: 6, background: COLORS.brand, marginTop: 15, marginLeft: 9, marginRight: 9 })
  return box(
    { alignItems: 'flex-start', marginBottom: 12 },
    box({ width: 44, flexShrink: 0 }, icon),
    text(value, { fontSize: 30, color: COLORS.text, lineHeight: 1.35, flex: 1 }),
  )
}

function businessLogo(content: ProposalContent, logo: StoredLogo | null): Node {
  if (logo) {
    return box(
      { width: 150, height: 150, borderRadius: 24, background: COLORS.white, border: `2px solid ${COLORS.line}`, alignItems: 'center', justifyContent: 'center' },
      image(dataUrl(logo.contentType, logo.data), 126, 126),
    )
  }
  // Sin logo: las iniciales del negocio en un círculo, para que el espacio no quede vacío.
  return box(
    { width: 150, height: 150, borderRadius: 75, background: COLORS.white, border: `3px solid ${COLORS.brand}`, alignItems: 'center', justifyContent: 'center' },
    text(initials(content.business), { fontSize: 56, fontWeight: 800, color: COLORS.brand }),
  )
}

/** El precio especial: la nota arriba y, por opción, el normal tachado al lado del nuevo. */
function specialPrices(lines: PriceLine[], note: string): Node {
  return box(
    { flexDirection: 'column', marginBottom: 20 },
    text(note, { fontSize: 22, fontWeight: 700, color: COLORS.brand, marginBottom: 10 }),
    ...lines.map((line) =>
      box(
        { alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 6 },
        text(`${line.label}:`, { fontSize: 28, fontWeight: 700, color: COLORS.ink, marginRight: 12 }),
        line.was && text(line.was, { fontSize: 24, color: COLORS.muted, textDecoration: 'line-through', marginRight: 12 }),
        text(`${line.now}${line.suffix}`, { fontSize: 28, fontWeight: 700, color: COLORS.ink }),
      ),
    ),
  )
}

export async function renderProposalImage(content: ProposalContent, logo: StoredLogo | null): Promise<Buffer> {
  const prismond = dataUrl('image/png', await prismondLogo())
  const tree = box(
    { width: IMAGE_WIDTH, height: IMAGE_HEIGHT, flexDirection: 'column', background: COLORS.white, fontFamily: 'Inter' },
    // Cabecera: Prismond y el negocio.
    box(
      { padding: '44px 72px 34px', alignItems: 'center', justifyContent: 'space-between', background: COLORS.brandSoft },
      image(prismond, 300, 104),
      businessLogo(content, logo),
    ),
    box(
      { flexDirection: 'column', padding: '38px 72px 0', flex: 1, overflow: 'hidden' },
      text(content.title, { fontSize: 50, fontWeight: 800, color: COLORS.ink, lineHeight: 1.15, marginBottom: 26 }),
      content.observations.length > 0 &&
        box(
          { flexDirection: 'column', marginBottom: 22 },
          sectionTitle('Lo que vimos'),
          ...content.observations.map((item) => bullet(item, 'dot')),
        ),
      box(
        { flexDirection: 'column', marginBottom: 22 },
        sectionTitle(`Te proponemos: ${content.packageName}`),
        ...content.benefits.map((item) => bullet(item, 'check')),
      ),
      content.fact &&
        box(
          { flexDirection: 'column', padding: '22px 28px', borderRadius: 20, background: COLORS.brandSoft, marginBottom: 24 },
          text(content.fact.text, { fontSize: 26, color: COLORS.ink, lineHeight: 1.35 }),
          text(`Fuente: ${content.fact.source}`, { fontSize: 20, color: COLORS.muted, marginTop: 8 }),
        ),
      content.priceLines && content.specialNote
        ? specialPrices(content.priceLines, content.specialNote)
        : content.price && text(content.price, { fontSize: 28, fontWeight: 700, color: COLORS.ink, marginBottom: content.offer ? 8 : 20 }),
      content.offer && text(content.offer, { fontSize: 22, color: COLORS.text, lineHeight: 1.35, marginBottom: 20 }),
    ),
    // Pie: la llamada a la acción y el contacto.
    box(
      { flexDirection: 'column', padding: '34px 72px 44px', background: COLORS.brand },
      text(content.cta, { fontSize: 32, fontWeight: 700, color: COLORS.white, lineHeight: 1.3 }),
      text(content.contact.join('  ·  '), { fontSize: 24, color: '#e4e2fd', marginTop: 12 }),
    ),
  )

  return renderPng(tree, IMAGE_WIDTH, IMAGE_HEIGHT)
}

/** Árbol de Satori → PNG, con la tipografía Inter. */
export async function renderPng(tree: Node, width: number, height: number): Promise<Buffer> {
  const fonts = (await interFonts()).map((font) => ({ name: 'Inter', data: font.data, weight: font.weight, style: 'normal' as const }))
  // Satori recibe un árbol tipo React; estos objetos tienen esa forma.
  const svg = await satori(tree as unknown as Parameters<typeof satori>[0], { width, height, fonts })
  return new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng()
}
