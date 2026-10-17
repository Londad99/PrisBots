import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { env } from './config/env.js'
import { localOnly } from './localOnly.js'
import { contactFinderRoutes } from './routes/contactFinder.js'
import { intakeRoutes } from './routes/intake.js'
import { prioritizationRoutes } from './routes/prioritization.js'
import { settingsRoutes } from './routes/settings.js'
import { statusRoutes } from './routes/status.js'

const app = new Hono()
  .basePath('/api')
  .use(localOnly)
  .route('/status', statusRoutes)
  .route('/settings', settingsRoutes)
  .route('/intake', intakeRoutes)
  .route('/contact-finder', contactFinderRoutes)
  .route('/prioritization', prioritizationRoutes)

// Solo escucha en esta máquina: PrisBots no se expone a la red.
serve({ fetch: app.fetch, port: env.PRISBOTS_PORT, hostname: '127.0.0.1' }, ({ port }) => {
  console.info(`PrisBots en http://127.0.0.1:${port}`)
})
