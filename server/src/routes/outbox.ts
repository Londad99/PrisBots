import { Hono } from 'hono'
import { z } from 'zod'
import { composeJob, pendingToCompose, startComposition } from '../composition/composeJob.js'
import { assistedLink } from '../composition/recipient.js'
import { type DraftRecord, getDraft, listDrafts, retiredPendingCount } from '../db/drafts.js'
import { getInboxMessage } from '../db/inbox.js'
import { variantStats } from '../composition/variantStats.js'
import { getLeadState } from '../db/leadState.js'
import { canMarkNotSeen, colombiaDatePlusDays, discardDraft, markNotSeen, markSent, markSentBatch, redraftAll, redraftDraft, retryCrmRegistration, SendError } from '../execution/markSent.js'
import { renderOperatorHtml } from '../execution/operatorFile.js'
import { formatProposalDate } from '../proposal/forDraft.js'
import { getLogo } from '../proposal/logos.js'
import type { JobState } from '../jobs/backgroundJob.js'
import { coldEmailPause, resumeColdEmails, type ColdEmailPause } from '../sending/bounceGuard.js'
import { cancelScheduled, scheduleEmail } from '../sending/emailScheduler.js'
import { gateContext, heldMessage, presendProblems, type GateContext } from '../sending/presendGate.js'
import { confirmRecipient, recipientDoubt } from '../sending/recipientCheck.js'
import { getSettings } from '../settings/settingsStore.js'

export interface OutboxDraft extends DraftRecord {
  /** WhatsApp con el texto escrito o el perfil de Instagram. */
  link: string | null
  /** Respuesta: lo que nos escribió el negocio. */
  theirMessage: string | null
  /** Hay logo del negocio: el primer mensaje por chat lleva su tarjeta. */
  hasLogo: boolean
  /** La revisión final lo retuvo (enlace de otro sitio, pedazo de la guía…): no se le pasa a la operadora. */
  held: string | null
  /** Se retuvo porque el contacto no parece del negocio: se libera con «Sí es su contacto». */
  recipientDoubt: boolean
  /** Instagram enviado sin respuesta: se puede marcar «No lo ha visto». */
  canMarkNotSeen: boolean
}

export interface OutboxResponse {
  job: JobState
  /** Seleccionados hoy que aún no tienen mensaje. */
  pendingToCompose: number
  ready: OutboxDraft[]
  /** Correos programados, en orden de salida. */
  scheduled: OutboxDraft[]
  inProgress: OutboxDraft[]
  postponed: OutboxDraft[]
  sentRecently: OutboxDraft[]
  /** En simulación no sale ningún correo, ni siquiera los programados. */
  dryRun: boolean
  /** Mensajes retirados por la versión nueva de la guía que el piloto está rehaciendo. */
  retiredForRedraft: number
  /** Freno por rebotes: los correos en frío no salen hasta que lo reanudes. */
  coldEmailPause: ColdEmailPause | null
}

async function withLink(draft: DraftRecord, gate: GateContext): Promise<OutboxDraft> {
  const inbound = draft.inboxId ? getInboxMessage(draft.inboxId) : null
  const problems = presendProblems(draft, gate)
  return {
    ...draft,
    link: assistedLink(draft),
    theirMessage: inbound ? (inbound.body ?? inbound.summary) : null,
    hasLogo: (await getLogo(draft.leadId)) !== null,
    held: problems.length > 0 ? heldMessage(problems) : null,
    recipientDoubt: gate.confirmedRecipients ? recipientDoubt(draft, gate.confirmedRecipients) !== null : false,
    canMarkNotSeen: canMarkNotSeen(draft, getLeadState(draft.leadId)?.stage ?? null),
  }
}

export async function withLinks(drafts: DraftRecord[]): Promise<OutboxDraft[]> {
  const gate = await gateContext((await getSettings()).smtpUser)
  return Promise.all(drafts.map((draft) => withLink(draft, gate)))
}

/** WhatsApp e Instagram aprobados que pasan la revisión final: lo que le toca a la operadora. */
export async function chatsForOperator(): Promise<OutboxDraft[]> {
  return (await withLinks(listDrafts(['APROBADO']).filter((draft) => draft.channel !== 'EMAIL'))).filter((draft) => !draft.held)
}
const idsSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(200) })
const RECENT_SENT = 50

function parseId(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

export const outboxRoutes = new Hono()
  .get('/', async (c) => {
    const body: OutboxResponse = {
      job: composeJob.snapshot(),
      pendingToCompose: pendingToCompose().length,
      ready: await withLinks(listDrafts(['APROBADO'])),
      scheduled: await withLinks(listDrafts(['PROGRAMADO']).sort((a, b) => (a.sendAfter ?? '').localeCompare(b.sendAfter ?? ''))),
      inProgress: await withLinks(listDrafts(['EN_CURSO'])),
      postponed: await withLinks(listDrafts(['APLAZADO'])),
      sentRecently: await withLinks(listDrafts(['ENVIADO']).slice(0, RECENT_SENT)),
      dryRun: (await getSettings()).dryRun,
      retiredForRedraft: retiredPendingCount(),
      coldEmailPause: coldEmailPause(),
    }
    return c.json(body)
  })
  .post('/compose', (c) => {
    if (!startComposition()) return c.json({ message: 'Ya hay una redacción en marcha' }, 409)
    return c.json(composeJob.snapshot(), 202)
  })
  .post('/redraft-all', (c) => c.json({ retired: redraftAll() }))
  .post('/resume-cold-emails', (c) => {
    resumeColdEmails()
    return c.json({ ok: true })
  })
  // «Marcar tanda como enviada»: los que dejaste marcados en la lista.
  .post('/sent-batch', async (c) => {
    const parsed = idsSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ message: 'Marca al menos un mensaje.' }, 400)
    return c.json(await markSentBatch(parsed.data.ids))
  })
  // Archivo para el operador (WhatsApp e Instagram aprobados): se descarga, se le pasa y lo abre en su navegador.
  .get('/operator.html', async () => {
    const drafts = await chatsForOperator()
    if (drafts.length === 0) return Response.json({ message: 'No hay mensajes por WhatsApp o Instagram para enviar.' }, { status: 404 })
    const today = colombiaDatePlusDays(0)
    const html = await renderOperatorHtml(drafts, formatProposalDate(today), `${today}-${drafts.map((draft) => draft.id).join('.')}`)
    return new Response(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': `attachment; filename="mensajes-para-enviar-${today}.html"` },
    })
  })
  // «Ya lo envié»: WhatsApp, Instagram o un correo enviado a mano.
  .post('/:id/sent', (c) => handle(c.req.param('id'), markSent))
  // Correo: se programa para el próximo hueco válido y sale solo.
  .post('/:id/send', (c) => handle(c.req.param('id'), scheduleEmail))
  .post('/:id/cancel', (c) => handle(c.req.param('id'), cancelScheduled))
  .post('/:id/crm-retry', (c) => handle(c.req.param('id'), retryCrmRegistration))
  .post('/:id/redraft', (c) => handle(c.req.param('id'), redraftDraft))
  .post('/:id/discard', (c) => handle(c.req.param('id'), discardDraft))
  // El contacto no lleva el nombre del negocio, pero alguien revisó que sí es suyo.
  .post('/:id/confirm-recipient', (c) =>
    handle(c.req.param('id'), (id) => {
      const draft = getDraft(id)
      if (!draft) throw new SendError('Ese mensaje no existe.', 404)
      confirmRecipient(draft.recipient)
      return draft
    }),
  )
  // Instagram: el primer mensaje sigue sin abrir, no se le mandan los toques.
  .post('/:id/not-seen', (c) => handle(c.req.param('id'), markNotSeen))
  // Cuántos respondieron a cada alternativa del primer mensaje.
  .get('/variants', (c) => c.json(variantStats()))

type DraftAction = (id: number) => DraftRecord | Promise<DraftRecord>

/** Ejecuta una acción sobre un mensaje y traduce los errores de negocio a su código HTTP. */
async function handle(rawId: string, action: DraftAction): Promise<Response> {
  const id = parseId(rawId)
  if (!id) return Response.json({ message: 'Id inválido' }, { status: 400 })
  try {
    const [view] = await withLinks([await action(id)])
    return Response.json(view)
  } catch (error) {
    if (error instanceof SendError) return Response.json({ message: error.message }, { status: error.status })
    throw error
  }
}
