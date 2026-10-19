/**
 * Correo en texto y en HTML (DISENO.md, sección 12). El cuerpo sigue siendo texto limpio, como
 * un correo escrito a una persona; la marca va solo en una franja de color y en la firma, con el
 * ícono de Prismond alojado en la web (no adjunto). Sin píxeles ni enlaces de seguimiento.
 */

export interface EmailParts {
  text: string
  html: string
}

/** Ícono publicado por PrismondWeb en una dirección fija (public/icon-512.png). */
export const BRAND_ICON_URL = 'https://www.prismond.com/icon-512.png'
const BRAND = '#5a47e5'
const INK = '#0f1330'
const TEXT = '#1e293b'
const MUTED = '#64748b'
const LINE = '#e2e8f0'
const FONT = 'font-family:Arial,Helvetica,sans-serif'

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function paragraphs(text: string, style: string): string {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p style="${style}">${escapeHtml(line)}</p>`)
    .join('\n')
}

/** Una línea de la firma: la web y el WhatsApp van como enlaces; lo demás, como texto. */
function signatureLine(line: string): string {
  const whatsapp = line.match(/^WhatsApp:\s*(.+)$/i)
  if (whatsapp?.[1]) {
    const digits = whatsapp[1].replace(/\D/g, '')
    return `WhatsApp: <a href="https://wa.me/${digits}" style="color:${BRAND};text-decoration:none">${escapeHtml(whatsapp[1].trim())}</a>`
  }
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(line)) {
    return `<a href="https://${escapeHtml(line)}" style="color:${BRAND};text-decoration:none">${escapeHtml(line)}</a>`
  }
  return escapeHtml(line)
}

/** Firma: ícono a la izquierda; nombre en negrita y, debajo, la web y el WhatsApp. */
function signatureBlock(signature: string): string {
  const [name = '', ...rest] = signature.split('\n').map((line) => line.trim()).filter(Boolean)
  const details = rest.map((line) => `<div style="${FONT};font-size:13px;line-height:1.6;color:${MUTED}">${signatureLine(line)}</div>`).join('\n')
  return [
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;padding-top:16px;border-top:1px solid ${LINE};width:100%">`,
    '<tr>',
    `<td style="width:52px;vertical-align:top;padding-top:16px"><img src="${BRAND_ICON_URL}" width="40" height="40" alt="Prismond" style="display:block;border:0;border-radius:8px"></td>`,
    `<td style="vertical-align:top;padding-top:16px"><div style="${FONT};font-size:14px;font-weight:bold;color:${INK}">${escapeHtml(name)}</div>`,
    details,
    '</td>',
    '</tr>',
    '</table>',
  ].join('\n')
}

export function buildEmail(body: string, signature: string | null): EmailParts {
  const text = signature ? `${body}\n\n--\n${signature}` : body
  const bodyStyle = `margin:0 0 14px;${FONT};font-size:15px;line-height:1.55;color:${TEXT}`
  const html = [
    '<!doctype html>',
    '<html lang="es"><body style="margin:0;padding:24px 16px;background:#ffffff">',
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px">',
    // Franja de marca: color sólido, sin imagen.
    `<tr><td style="height:4px;background:${BRAND};border-radius:2px;font-size:0;line-height:0">&nbsp;</td></tr>`,
    '<tr><td style="padding-top:24px">',
    paragraphs(body, bodyStyle),
    signature ? signatureBlock(signature) : '',
    '</td></tr>',
    '</table>',
    '</body></html>',
  ]
    .filter(Boolean)
    .join('\n')
  return { text, html }
}
