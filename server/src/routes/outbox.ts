import { Hono } from 'hono'
import { composeJob, pendingToCompose, startComposition } from '../composition/composeJob.js'
import { assistedLink } from '../composition/recipient.js'
import { listDrafts, retiredPendingCount, type DraftRecord } from '../db/drafts.js'
import { getInboxMessage } from '../db/inbox.js'
import { discardDraft, markSent, redraftDraft, retryCrmRegistration, SendError } from '../execution/markSent.js'
import type { JobState } from '../jobs/backgroundJob.js'
import { cancelScheduled, scheduleEmail } from '../sending/emailScheduler.js'
import { getSettings } from '../settings/settingsStore.js'

export interface OutboxDraft extends DraftRecord {
  /** WhatsApp con el texto escrito o el perfil de Instagram. */
  link: string | null
  /** Respuesta: lo que nos escribió el negocio. */
  theirMessage: string | null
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
}

function withLink(draft: DraftRecord): OutboxDraft {
  const inbound = draft.inboxId ? getInboxMessage(draft.inboxId) : null
  return { ...draft, link: assistedLink(draft), theirMessage: inbound ? (inbound.body ?? inbound.summary) : null }
}
const RECENT_SENT = 20

function parseId(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

export const outboxRoutes = new Hono()
  .get('/', async (c) => {
    const body: OutboxResponse = {
      job: composeJob.snapshot(),
      pendingToCompose: pendingToCompose().length,
      ready: listDrafts(['APROBADO']).map(withLink),
      scheduled: listDrafts(['PROGRAMADO'])
        .sort((a, b) => (a.sendAfter ?? '').localeCompare(b.sendAfter ?? ''))
        .map(withLink),
      inProgress: listDrafts(['EN_CURSO']).map(withLink),
      postponed: listDrafts(['APLAZADO']).map(withLink),
      sentRecently: listDrafts(['ENVIADO']).slice(0, RECENT_SENT).map(withLink),
      dryRun: (await getSettings()).dryRun,
      retiredForRedraft: retiredPendingCount(),
    }
    return c.json(body)
  })
  .post('/compose', (c) => {
    if (!startComposition()) return c.json({ message: 'Ya hay una redacción en marcha' }, 409)
    return c.json(composeJob.snapshot(), 202)
  })
  // «Ya lo envié»: WhatsApp, Instagram o un correo enviado a mano.
  .post('/:id/sent', (c) => handle(c.req.param('id'), markSent))
  // Correo: se programa para el próximo hueco válido y sale solo.
  .post('/:id/send', (c) => handle(c.req.param('id'), scheduleEmail))
  .post('/:id/cancel', (c) => handle(c.req.param('id'), cancelScheduled))
  .post('/:id/crm-retry', (c) => handle(c.req.param('id'), retryCrmRegistration))
  .post('/:id/redraft', (c) => handle(c.req.param('id'), redraftDraft))
  .post('/:id/discard', (c) => handle(c.req.param('id'), discardDraft))

type DraftAction = (id: number) => DraftRecord | Promise<DraftRecord>

/** Ejecuta una acción sobre un mensaje y traduce los errores de negocio a su código HTTP. */
async function handle(rawId: string, action: DraftAction): Promise<Response> {
  const id = parseId(rawId)
  if (!id) return Response.json({ message: 'Id inválido' }, { status: 400 })
  try {
    return Response.json(withLink(await action(id)))
  } catch (error) {
    if (error instanceof SendError) return Response.json({ message: error.message }, { status: error.status })
    throw error
  }
}
