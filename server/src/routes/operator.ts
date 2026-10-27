import { Hono } from 'hono'
import { markSent, SendError } from '../execution/markSent.js'
import { chatsForOperator } from './outbox.js'

/** Lo que ve la operadora por Tailscale: los WhatsApp e Instagram listos, y marcar «Ya lo envié». */
export const operatorRoutes = new Hono()
  .get('/drafts', async (c) => c.json(await chatsForOperator()))
  .post('/drafts/:id/sent', async (c) => {
    const id = Number(c.req.param('id'))
    // Solo los suyos: un correo o algo retenido no se marca desde aquí.
    if (!(await chatsForOperator()).some((draft) => draft.id === id)) return c.json({ message: 'Ese mensaje ya no está en tu lista.' }, 404)
    try {
      return c.json(await markSent(id))
    } catch (error) {
      if (error instanceof SendError) return c.json({ message: error.message }, error.status)
      throw error
    }
  })
