import { Hono } from 'hono'
import { z } from 'zod'
import { loadDossier } from '../intake/dossierLoader.js'
import { colombiaDatePlusDays } from '../execution/markSent.js'
import { PackageError } from '../packages/packages.js'
import type { ProposalVariant } from '../proposal/content.js'
import { formatProposalDate as formatDate, proposalFileName as fileName, ProposalError, proposalForDraft } from '../proposal/forDraft.js'
import { googleViewForDraft, sketchForDraft } from '../proposal/visualsForDraft.js'
import { renderProposalImage } from '../proposal/image.js'
import { fetchLogoFromWebsite, getLogo, parseDataUrl, removeLogo, saveLogo } from '../proposal/logos.js'
import { renderProposalPdf } from '../proposal/pdf.js'

/** Imagen y PDF de la propuesta de un mensaje, y logos de los negocios. */

const variantSchema = z.enum(['REFRESCO', 'RESPUESTA']).catch('REFRESCO')
const uploadSchema = z.object({ dataUrl: z.string().max(3_000_000) })

function idParam(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

async function renderOr404<T>(work: () => Promise<T>): Promise<T | Response> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof ProposalError || error instanceof PackageError) return Response.json({ message: error.message }, { status: 404 })
    throw error
  }
}

async function visualResponse(rawId: string, render: (id: number) => Promise<{ png: Buffer; business: string }>, prefix: string): Promise<Response> {
  const id = idParam(rawId)
  if (!id) return Response.json({ message: 'Id inválido' }, { status: 400 })
  const result = await renderOr404(() => render(id))
  if (result instanceof Response) return result
  return new Response(new Uint8Array(result.png), {
    headers: { 'Content-Type': 'image/png', 'Content-Disposition': `inline; filename="${fileName(result.business, 'png').replace('propuesta-', prefix)}"` },
  })
}

export const proposalRoutes = new Hono()
  .get('/drafts/:id/image', async (c) => {
    const id = idParam(c.req.param('id'))
    if (!id) return c.json({ message: 'Id inválido' }, 400)
    const variant: ProposalVariant = variantSchema.parse(c.req.query('variant'))
    const result = await renderOr404(async () => {
      const { content, logo, business } = await proposalForDraft(id, variant)
      return { png: await renderProposalImage(content, logo), business }
    })
    if (result instanceof Response) return result
    return new Response(new Uint8Array(result.png), {
      headers: { 'Content-Type': 'image/png', 'Content-Disposition': `inline; filename="${fileName(result.business, 'png')}"` },
    })
  })
  .get('/drafts/:id/pdf', async (c) => {
    const id = idParam(c.req.param('id'))
    if (!id) return c.json({ message: 'Id inválido' }, 400)
    const variant: ProposalVariant = variantSchema.parse(c.req.query('variant') ?? 'RESPUESTA')
    const result = await renderOr404(async () => {
      const { content, logo, business } = await proposalForDraft(id, variant)
      return { pdf: await renderProposalPdf(content, logo, formatDate(colombiaDatePlusDays(0))), business }
    })
    if (result instanceof Response) return result
    return new Response(new Uint8Array(result.pdf), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${fileName(result.business, 'pdf')}"` },
    })
  })
  // Boceto de su página (respuesta por chat) e imagen de cómo lo ven hoy en Google (día 7).
  .get('/drafts/:id/sketch', (c) => visualResponse(c.req.param('id'), sketchForDraft, 'boceto-'))
  .get('/drafts/:id/google', (c) => visualResponse(c.req.param('id'), googleViewForDraft, 'google-'))
  .get('/logos/:leadId', async (c) => {
    const leadId = idParam(c.req.param('leadId'))
    const logo = leadId ? await getLogo(leadId) : null
    if (!logo) return c.json({ message: 'Ese negocio no tiene logo cargado.' }, 404)
    return new Response(new Uint8Array(logo.data), { headers: { 'Content-Type': logo.contentType, 'Cache-Control': 'no-store' } })
  })
  .post('/logos/:leadId', async (c) => {
    const leadId = idParam(c.req.param('leadId'))
    const parsed = uploadSchema.safeParse(await c.req.json().catch(() => null))
    const logo = parsed.success ? parseDataUrl(parsed.data.dataUrl) : null
    if (!leadId || !logo) return c.json({ message: 'Sube una imagen PNG o JPG de máximo 2 MB.' }, 400)
    await saveLogo(leadId, logo)
    return c.json({ ok: true })
  })
  .post('/logos/:leadId/auto', async (c) => {
    const leadId = idParam(c.req.param('leadId'))
    if (!leadId) return c.json({ message: 'Id inválido' }, 400)
    const dossier = await loadDossier(leadId)
    if (!dossier.website) return c.json({ message: 'Este negocio no tiene web: sube el logo a mano.' }, 404)
    const found = await fetchLogoFromWebsite(leadId, dossier.website)
    return found ? c.json({ ok: true }) : c.json({ message: 'No se encontró un logo en su web: súbelo a mano.' }, 404)
  })
  .post('/logos/:leadId/remove', async (c) => {
    const leadId = idParam(c.req.param('leadId'))
    if (!leadId) return c.json({ message: 'Id inválido' }, 400)
    await removeLogo(leadId)
    return c.json({ ok: true })
  })
