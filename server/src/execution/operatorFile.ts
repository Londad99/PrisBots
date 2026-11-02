import type { DraftRecord } from '../db/drafts.js'
import { COLORS, prismondLogo } from '../proposal/brand.js'
import { proposalForDraft } from '../proposal/forDraft.js'
import { googleViewForDraft, hasGoogleView, hasSketch, sketchForDraft } from '../proposal/visualsForDraft.js'
import { renderProposalImage } from '../proposal/image.js'

/**
 * Archivo para un operador de Prismond que solo entra, pega y envía (WhatsApp e Instagram).
 * Una página web en un solo .html (imágenes incluidas), que se abre en el navegador del PC o del
 * celular: botones para copiar la imagen y el mensaje y para abrir el chat. Antes era un PDF, pero
 * de un PDF no se puede copiar la imagen para pegarla en el chat (2026-10-26).
 * Lleva números de teléfono: se comparte solo con ese operador.
 */

/** 573001234567 → +57 300 123 4567 */
export function formatMobile(recipient: string): string {
  const match = recipient.match(/^57(\d{3})(\d{3})(\d{4})$/)
  return match ? `+57 ${match[1]} ${match[2]} ${match[3]}` : recipient
}

/** A quién va, como lo buscará el operador. */
export function targetLabel(draft: Pick<DraftRecord, 'channel' | 'recipient'>): string {
  return draft.channel === 'WHATSAPP' ? `WhatsApp ${formatMobile(draft.recipient)}` : `Instagram @${draft.recipient}`
}

/** El chat, sin el texto escrito: así la imagen va primero. */
function chatLink(draft: Pick<DraftRecord, 'channel' | 'recipient'>): string {
  return draft.channel === 'WHATSAPP' ? `https://wa.me/${draft.recipient}` : `https://www.instagram.com/${draft.recipient}/`
}

/** Una imagen que no se pudo armar (sin estrategia, ya tiene página…) no frena el mensaje: va sin ella. */
async function orNull(work: () => Promise<Buffer>): Promise<Buffer | null> {
  try {
    return await work()
  } catch {
    return null
  }
}

/**
 * Las imágenes que van antes del mensaje (decisiones del 2026-11-01): en la respuesta, el boceto de
 * su página y la propuesta; en el día 7, cómo lo ven hoy en Google. Lo demás va sin imagen.
 */
async function imagesFor(draft: DraftRecord): Promise<Buffer[]> {
  const images: Array<Buffer | null> = []
  if (hasSketch(draft)) images.push(await orNull(async () => (await sketchForDraft(draft.id)).png))
  if (draft.kind === 'RESPUESTA') {
    images.push(await orNull(async () => {
      const { content, logo } = await proposalForDraft(draft.id, 'RESPUESTA')
      return renderProposalImage(content, logo)
    }))
  }
  if (hasGoogleView(draft)) images.push(await orNull(async () => (await googleViewForDraft(draft.id)).png))
  return images.filter((image): image is Buffer => image !== null)
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const pngData = (png: Buffer) => `data:image/png;base64,${png.toString('base64')}`

function draftSection(draft: DraftRecord, images: Buffer[], index: number, total: number): string {
  const imageBlocks = images.map((image, position) => `<div class="step">${position + 1}.º ${images.length > 1 ? `Imagen ${position + 1}` : 'La imagen'}</div>
    <img class="card" src="${pngData(image)}" alt="Imagen para ${escapeHtml(draft.business)}">
    <button type="button" data-copy-image>Copiar imagen</button>`)
  const imageBlock = images.length > 0
    ? `${imageBlocks.join('\n    ')}
    <div class="step">${images.length + 1}.º El mensaje</div>`
    : '<div class="step">El mensaje</div>'
  return `<section class="draft" data-id="${draft.id}">
    <div class="count">${index + 1} de ${total}</div>
    <h2>${escapeHtml(draft.business)}</h2>
    <div class="target">${escapeHtml(targetLabel(draft))}</div>
    <a class="button primary" href="${escapeHtml(chatLink(draft))}" target="_blank" rel="noopener noreferrer">Abrir el chat</a>
    ${imageBlock}
    <div class="message">${escapeHtml(draft.body ?? '')}</div>
    <button type="button" data-copy-text>Copiar mensaje</button>
    <label class="sent"><input type="checkbox" data-sent> Enviado</label>
  </section>`
}

const STYLE = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f8fafc; color: ${COLORS.text}; font: 16px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  main { max-width: 640px; margin: 0 auto; padding: 24px 16px 64px; }
  header img { height: 40px; }
  h1 { color: ${COLORS.ink}; font-size: 24px; margin: 16px 0 4px; }
  h2 { color: ${COLORS.ink}; font-size: 20px; margin: 0; }
  ol { padding-left: 20px; }
  .muted, .count { color: ${COLORS.muted}; font-size: 14px; }
  .progress { position: sticky; top: 0; background: ${COLORS.brandSoft}; color: ${COLORS.brandDark}; font-weight: 600; padding: 10px 16px; border-radius: 12px; margin: 16px 0; z-index: 1; }
  .draft { background: #fff; border: 1px solid ${COLORS.line}; border-radius: 16px; padding: 20px; margin: 16px 0; transition: opacity .2s; }
  .draft.done { opacity: .45; }
  .target { color: ${COLORS.brand}; font-weight: 600; margin: 2px 0 12px; }
  .step { font-weight: 600; color: ${COLORS.ink}; margin: 16px 0 8px; }
  img.card { display: block; width: 100%; max-width: 360px; border-radius: 12px; border: 1px solid ${COLORS.line}; }
  .message { white-space: pre-wrap; background: #f8fafc; border: 1px solid ${COLORS.line}; border-radius: 12px; padding: 14px; }
  button, .button { display: inline-block; margin-top: 10px; padding: 10px 16px; border-radius: 10px; border: 1px solid ${COLORS.line}; background: #fff; color: ${COLORS.ink}; font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
  .primary { background: ${COLORS.brand}; border-color: ${COLORS.brand}; color: #fff; }
  button.ok { background: ${COLORS.success}; border-color: ${COLORS.success}; color: #fff; }
  .sent { display: flex; gap: 8px; align-items: center; margin-top: 16px; font-weight: 600; color: ${COLORS.ink}; }
  .sent input { width: 22px; height: 22px; }
  .hint { display: block; color: ${COLORS.muted}; font-size: 13px; margin-top: 4px; }
`

/** Copiar con un toque; si el navegador no deja, dice cómo hacerlo a mano. «Enviado» se recuerda en ese navegador. */
const SCRIPT = `
  const storeKey = 'prismond-enviados-' + document.body.dataset.batch;
  const read = () => { try { return JSON.parse(localStorage.getItem(storeKey) || '[]'); } catch { return []; } };
  const write = (ids) => { try { localStorage.setItem(storeKey, JSON.stringify(ids)); } catch {} };
  function flash(button, text) {
    const original = button.dataset.label || button.textContent;
    button.dataset.label = original;
    button.textContent = text;
    button.classList.add('ok');
    setTimeout(() => { button.textContent = original; button.classList.remove('ok'); }, 1800);
  }
  function hint(button, text) {
    let note = button.nextElementSibling;
    if (!note || !note.classList.contains('hint')) { note = document.createElement('span'); note.className = 'hint'; button.after(note); }
    note.textContent = text;
  }
  function progress() {
    const all = document.querySelectorAll('.draft').length;
    const done = document.querySelectorAll('.draft.done').length;
    document.getElementById('progress').textContent = done + ' de ' + all + ' enviados';
  }
  async function copyText(button, message) {
    try {
      await navigator.clipboard.writeText(message.innerText);
      flash(button, 'Copiado ✓');
    } catch {
      const range = document.createRange();
      range.selectNodeContents(message);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      // La forma antigua no pide permiso: sirve donde el navegador bloquea el portapapeles.
      if (document.execCommand('copy')) flash(button, 'Copiado ✓');
      else hint(button, 'Quedó seleccionado: cópialo con Ctrl+C o con «Copiar».');
    }
  }
  async function copyImage(button, img) {
    try {
      const blob = await (await fetch(img.src)).blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flash(button, 'Imagen copiada ✓');
    } catch {
      hint(button, 'Este navegador no deja: clic derecho (o mantén presionada) la imagen → Copiar imagen.');
    }
  }
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const section = button.closest('.draft');
    if (button.hasAttribute('data-copy-text')) copyText(button, section.querySelector('.message'));
    if (button.hasAttribute('data-copy-image')) copyImage(button, button.previousElementSibling);
  });
  document.addEventListener('change', (event) => {
    if (!event.target.matches('[data-sent]')) return;
    const section = event.target.closest('.draft');
    section.classList.toggle('done', event.target.checked);
    const ids = read().filter((id) => id !== section.dataset.id);
    if (event.target.checked) ids.push(section.dataset.id);
    write(ids);
    progress();
  });
  for (const id of read()) {
    const section = document.querySelector('.draft[data-id="' + id + '"]');
    if (section) { section.classList.add('done'); section.querySelector('[data-sent]').checked = true; }
  }
  progress();
`

export async function renderOperatorHtml(drafts: DraftRecord[], date: string, batchId: string): Promise<string> {
  const sections: string[] = []
  for (const [index, draft] of drafts.entries()) sections.push(draftSection(draft, await imagesFor(draft), index, drafts.length))
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mensajes para enviar · ${escapeHtml(date)}</title>
<style>${STYLE}</style>
</head>
<body data-batch="${escapeHtml(batchId)}">
<main>
  <header><img src="${pngData(await prismondLogo())}" alt="Prismond"></header>
  <h1>Mensajes para enviar</h1>
  <div class="muted">${drafts.length} mensajes · ${escapeHtml(date)}</div>
  <ol>
    <li>Ábrelo en Chrome (en el PC o en el celular), no en la vista previa de WhatsApp o del correo.</li>
    <li>En cada negocio, toca «Abrir el chat».</li>
    <li>Si tiene imágenes: «Copiar imagen», pégala en el chat y envíala, una por una y en orden. Después, el mensaje.</li>
    <li>«Copiar mensaje», pégalo tal cual, sin cambiar nada, y envíalo.</li>
    <li>Marca «Enviado». Al terminar, avisa cuáles NO pudiste enviar.</li>
  </ol>
  <div class="progress" id="progress"></div>
  ${sections.join('\n  ')}
</main>
<script>${SCRIPT}</script>
</body>
</html>`
}
