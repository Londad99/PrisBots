import PDFDocument from 'pdfkit'
import { COLORS, interFonts, prismondLogo } from './brand.js'
import { initials, type ProposalContent } from './content.js'
import type { StoredLogo } from './logos.js'

/**
 * Propuesta en PDF (A4) para el correo de respuesta: lo mismo que la imagen, con el detalle
 * de «Qué recibes», la inversión y los próximos pasos. Se genera en el equipo con PDFKit.
 */

const MARGIN = 56
const PAGE_WIDTH = 595.28
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2

export async function renderProposalPdf(content: ProposalContent, logo: StoredLogo | null, date: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, info: { Title: content.title, Author: 'Prismond' } })
  const chunks: Buffer[] = []
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))))

  for (const font of await interFonts()) doc.registerFont(`Inter-${font.weight}`, font.data)

  header(doc, await prismondLogo(), content, logo)
  doc.font('Inter-800').fontSize(24).fillColor(COLORS.ink).text(content.title, MARGIN, 150, { width: CONTENT_WIDTH })
  doc.font('Inter-400').fontSize(10).fillColor(COLORS.muted).text(date, { width: CONTENT_WIDTH })

  if (content.observations.length > 0) {
    section(doc, 'Lo que vimos')
    bullets(doc, content.observations, COLORS.brand)
  }
  section(doc, `Te proponemos: ${content.packageName}`)
  bullets(doc, content.benefits, COLORS.success)
  if (content.clientItems.length > 0) {
    section(doc, 'Qué recibes')
    bullets(doc, content.clientItems, COLORS.brand)
  }
  if (content.fact) factBox(doc, content.fact)
  if (content.price) {
    section(doc, 'Inversión')
    doc.font('Inter-600').fontSize(12).fillColor(COLORS.ink).text(content.price, { width: CONTENT_WIDTH })
    if (content.offer) {
      doc.moveDown(0.3)
      doc.font('Inter-400').fontSize(11).fillColor(COLORS.text).text(content.offer, { width: CONTENT_WIDTH })
    }
  }
  section(doc, 'Próximo paso')
  doc.font('Inter-600').fontSize(12).fillColor(COLORS.ink).text(content.cta, { width: CONTENT_WIDTH })
  footer(doc, content.contact)

  doc.end()
  return done
}

function header(doc: PDFKit.PDFDocument, prismond: Buffer, content: ProposalContent, logo: StoredLogo | null): void {
  doc.rect(0, 0, PAGE_WIDTH, 120).fill(COLORS.brandSoft)
  doc.image(prismond, MARGIN, 38, { height: 44 })
  const size = 72
  const x = PAGE_WIDTH - MARGIN - size
  const y = 24
  if (logo) {
    doc.roundedRect(x, y, size, size, 12).fill(COLORS.white)
    doc.image(logo.data, x + 6, y + 6, { fit: [size - 12, size - 12], align: 'center', valign: 'center' })
  } else {
    // Sin logo del negocio: sus iniciales, para que el espacio no quede vacío.
    doc.circle(x + size / 2, y + size / 2, size / 2).lineWidth(2).fillAndStroke(COLORS.white, COLORS.brand)
    doc.font('Inter-800').fontSize(24).fillColor(COLORS.brand).text(initials(content.business), x, y + size / 2 - 14, { width: size, align: 'center' })
  }
}

function section(doc: PDFKit.PDFDocument, title: string): void {
  doc.moveDown(1.2)
  doc.font('Inter-700').fontSize(10).fillColor(COLORS.brand).text(title.toUpperCase(), MARGIN, doc.y, { width: CONTENT_WIDTH, characterSpacing: 1 })
  doc.moveDown(0.4)
}

function bullets(doc: PDFKit.PDFDocument, items: string[], color: string): void {
  for (const item of items) {
    const y = doc.y
    doc.circle(MARGIN + 4, y + 7, 2.6).fill(color)
    doc.font('Inter-400').fontSize(12).fillColor(COLORS.text).text(item, MARGIN + 16, y, { width: CONTENT_WIDTH - 16 })
    doc.moveDown(0.3)
  }
}

function factBox(doc: PDFKit.PDFDocument, fact: { text: string; source: string }): void {
  doc.moveDown(1)
  const top = doc.y
  doc.font('Inter-400').fontSize(11)
  const textHeight = doc.heightOfString(fact.text, { width: CONTENT_WIDTH - 28 })
  const boxHeight = textHeight + 40
  doc.roundedRect(MARGIN, top, CONTENT_WIDTH, boxHeight, 10).fill(COLORS.brandSoft)
  doc.fillColor(COLORS.ink).text(fact.text, MARGIN + 14, top + 12, { width: CONTENT_WIDTH - 28 })
  doc.font('Inter-400').fontSize(8.5).fillColor(COLORS.muted).text(`Fuente: ${fact.source}`, MARGIN + 14, top + 16 + textHeight, { width: CONTENT_WIDTH - 28 })
  doc.x = MARGIN
  doc.y = top + boxHeight
}

function footer(doc: PDFKit.PDFDocument, contact: string[]): void {
  const bottom = doc.page.height - 60
  // El pie va dentro del margen inferior: sin esto, PDFKit lo pasaría a una página nueva.
  doc.page.margins.bottom = 0
  doc.rect(0, bottom, PAGE_WIDTH, 60).fill(COLORS.brand)
  doc.font('Inter-600').fontSize(10).fillColor(COLORS.white)
    .text(['Equipo Prismond', ...contact].join('   ·   '), MARGIN, bottom + 24, { width: CONTENT_WIDTH, align: 'center', lineBreak: false })
}
