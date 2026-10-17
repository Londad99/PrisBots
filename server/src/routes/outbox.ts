import { Hono } from 'hono'
import { composeJob, startComposition } from '../composition/composeJob.js'
import { assistedLink } from '../composition/recipient.js'
import { listDrafts, type DraftRecord } from '../db/drafts.js'
import { listLeadStates } from '../db/leadState.js'
import { discardDraft, markSent, SendError } from '../execution/markSent.js'
import type { JobState } from '../jobs/backgroundJob.js'

export interface OutboxDraft extends DraftRecord {
  /** WhatsApp con el texto escrito o el perfil de Instagram. */
  link: string | null
}

export interface OutboxResponse {
  job: JobState
  /** Seleccionados hoy que aún no tienen mensaje. */
  pendingToCompose: number
  ready: OutboxDraft[]
  inProgress: OutboxDraft[]
  postponed: OutboxDraft[]
  sentRecently: OutboxDraft[]
}

const withLink = (draft: DraftRecord): OutboxDraft => ({ ...draft, link: assistedLink(draft) })
const RECENT_SENT = 20

function parseId(raw: string): number | null {
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

export const outboxRoutes = new Hono()
  .get('/', (c) => {
    const body: OutboxResponse = {
      job: composeJob.snapshot(),
      pendingToCompose: listLeadStates().filter((state) => state.stage === 'SELECCIONADO').length,
      ready: listDrafts(['APROBADO']).map(withLink),
      inProgress: listDrafts(['EN_CURSO']).map(withLink),
      postponed: listDrafts(['APLAZADO']).map(withLink),
      sentRecently: listDrafts(['ENVIADO']).slice(0, RECENT_SENT).map(withLink),
    }
    return c.json(body)
  })
  .post('/compose', (c) => {
    if (!startComposition()) return c.json({ message: 'Ya hay una redacción en marcha' }, 409)
    return c.json(composeJob.snapshot(), 202)
  })
  .post('/:id/sent', async (c) => {
    const id = parseId(c.req.param('id'))
    if (!id) return c.json({ message: 'Id inválido' }, 400)
    try {
      return c.json(withLink(await markSent(id)))
    } catch (error) {
      if (error instanceof SendError) return c.json({ message: error.message }, error.status)
      throw error
    }
  })
  .post('/:id/discard', (c) => {
    const id = parseId(c.req.param('id'))
    if (!id) return c.json({ message: 'Id inválido' }, 400)
    try {
      return c.json(withLink(discardDraft(id)))
    } catch (error) {
      if (error instanceof SendError) return c.json({ message: error.message }, error.status)
      throw error
    }
  })
