/**
 * Correo en texto y en HTML ligero (DISENO.md, sección 12): sin imágenes ni enlaces de
 * seguimiento, para que parezca lo que es, un correo escrito a una persona.
 */

export interface EmailParts {
  text: string
  html: string
}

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

export function buildEmail(body: string, signature: string | null): EmailParts {
  const text = signature ? `${body}\n\n--\n${signature}` : body
  const bodyStyle = 'margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1e293b'
  const signatureStyle = 'margin:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#64748b'
  const html = [
    '<!doctype html>',
    '<html lang="es"><body style="margin:0;padding:24px;background:#ffffff">',
    '<div style="max-width:560px">',
    paragraphs(body, bodyStyle),
    signature ? `<div style="margin-top:20px;padding-top:12px;border-top:1px solid #e2e8f0">\n${paragraphs(signature, signatureStyle)}\n</div>` : '',
    '</div>',
    '</body></html>',
  ]
    .filter(Boolean)
    .join('\n')
  return { text, html }
}
