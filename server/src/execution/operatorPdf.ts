import PDFDocument from 'pdfkit'
import { assistedLink } from '../composition/recipient.js'
import type { DraftRecord } from '../db/drafts.js'
import { COLORS, interFonts, prismondLogo } from '../proposal/brand.js'
import { cardForDraft, hasCard } from '../proposal/cardForDraft.js'
import { proposalForDraft } from '../proposal/forDraft.js'
import { renderProposalImage } from '../proposal/image.js'

/**
 * PDF para un operador de Prismond que solo entra, pega y envía (WhatsApp e Instagram).
 * Un negocio por página: a quién escribir (con el enlace), la imagen si la hay y el mensaje.
 * Lleva números de teléfono: se comparte solo con ese operador.
 */

const MARGIN = 50
const PAGE_WIDTH = 595.28
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2
const IMAGE_WIDTH = 210

/** 573001234567 → +57 300 123 4567 */
export function formatMobile(recipient: string): string {
  const match = recipient.match(/^57(\d{3})(\d{3})(\d{4})$/)
  return match ? `+57 ${match[1]} ${match[2]} ${match[3]}` : recipient
}

/** A quién va, como lo buscará el operador. */
export function targetLabel(draft: Pick<DraftRecord, 'channel' | 'recipient'>): string {
  return draft.channel === 'WHATSAPP' ? `WhatsApp ${formatMobile(draft.recipient)}` : `Instagram @${draft.recipient}`
}

/** La imagen que va con el mensaje: la tarjeta en el primero (si hay logo) o la propuesta en el refresco y la respuesta. */
async function imageFor(draft: DraftRecord): Promise<Buffer | null> {
  try {
    if (hasCard(draft)) return (await cardForDraft(draft.id)).png
    const variant = draft.kind === 'RESPUESTA' ? 'RESPUESTA' : draft.touch === 2 ? 'REFRESCO' : null
    if (!variant) return null
    const { content, logo } = await proposalForDraft(draft.id, variant)
    return await renderProposalImage(content, logo)
  } catch {
    // Sin logo o sin estrategia: el mensaje va sin imagen.
    return null
  }
}

function instructions(doc: PDFKit.PDFDocument, total: number, date: string): void {
  doc.font('Inter-800').fontSize(22).fillColor(COLORS.ink).text('Mensajes para enviar', MARGIN, 120)
  doc.font('Inter-400').fontSize(11).fillColor(COLORS.muted).text(`${total} mensajes · ${date}`)
  doc.moveDown(1.2)
  const steps = [
    'Abre el enlace de cada página (o busca el número o la cuenta).',
    'Si la página tiene imagen, envía primero la imagen y después el mensaje.',
    'Copia el mensaje tal cual, sin cambiar nada.',
    'Marca la casilla «Enviado».',
    'Al terminar, avisa cuáles NO pudiste enviar, para no marcarlos como enviados.',
  ]
  steps.forEach((step, index) => {
    doc.font('Inter-600').fontSize(12).fillColor(COLORS.ink).text(`${index + 1}. `, { continued: true })
    doc.font('Inter-400').text(step, { width: CONTENT_WIDTH })
    doc.moveDown(0.5)
  })
}

async function draftPage(doc: PDFKit.PDFDocument, draft: DraftRecord, index: number, total: number): Promise<void> {
  doc.addPage()
  doc.font('Inter-400').fontSize(9).fillColor(COLORS.muted).text(`${index + 1} de ${total}`, MARGIN, 30, { width: CONTENT_WIDTH, align: 'right' })
  doc.font('Inter-800').fontSize(18).fillColor(COLORS.ink).text(draft.business, MARGIN, 50, { width: CONTENT_WIDTH })
  doc.font('Inter-600').fontSize(12).fillColor(COLORS.brand).text(targetLabel(draft))
  // En el PDF, el chat sin el texto escrito: el enlace con todo el mensaje no cabe en la página.
  const link = draft.channel === 'WHATSAPP' ? `https://wa.me/${draft.recipient}` : assistedLink(draft)
  if (link) doc.font('Inter-400').fontSize(10).fillColor(COLORS.brandDark).text(link, { link, underline: true, width: CONTENT_WIDTH })
  doc.moveDown(0.8)

  const image = await imageFor(draft)
  if (image) {
    const top = doc.y
    doc.image(image, MARGIN, top, { width: IMAGE_WIDTH })
    doc.font('Inter-400').fontSize(9).fillColor(COLORS.muted).text('1.º la imagen', MARGIN + IMAGE_WIDTH + 12, top)
    doc.y = top + IMAGE_WIDTH * imageHeightRatio(image) + 14
  }

  doc.font('Inter-600').fontSize(11).fillColor(COLORS.ink).text(image ? '2.º el mensaje' : 'Mensaje', MARGIN, doc.y)
  doc.moveDown(0.3)
  doc.font('Inter-400').fontSize(11.5).fillColor(COLORS.text).text(draft.body ?? '', { width: CONTENT_WIDTH, lineGap: 3, paragraphGap: 8 })

  doc.moveDown(1)
  const boxY = doc.y
  doc.rect(MARGIN, boxY, 14, 14).lineWidth(1.2).stroke(COLORS.muted)
  doc.font('Inter-600').fontSize(11).fillColor(COLORS.ink).text('Enviado', MARGIN + 22, boxY + 1)
}

/** Alto ÷ ancho de un PNG, leído de su cabecera. */
function imageHeightRatio(png: Buffer): number {
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  return width > 0 ? height / width : 1
}

export async function renderOperatorPdf(drafts: DraftRecord[], date: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, info: { Title: 'Mensajes para enviar', Author: 'Prismond' } })
  const chunks: Buffer[] = []
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))))
  for (const font of await interFonts()) doc.registerFont(`Inter-${font.weight}`, font.data)

  doc.image(await prismondLogo(), MARGIN, 50, { height: 44 })
  instructions(doc, drafts.length, date)
  for (const [index, draft] of drafts.entries()) await draftPage(doc, draft, index, drafts.length)

  doc.end()
  return done
}
