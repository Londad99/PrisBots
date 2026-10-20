import { Hono } from 'hono'
import { autopilotState, runCycle } from '../autopilot/autopilot.js'

export const autopilotRoutes = new Hono()
  .get('/', async (c) => c.json(await autopilotState()))
  // «Correr ahora»: una vuelta completa sin esperar al próximo turno (también fuera de horario).
  .post('/run', async (c) => {
    if (!runCycle()) return c.json({ message: 'El piloto automático ya está trabajando' }, 409)
    return c.json(await autopilotState(), 202)
  })
