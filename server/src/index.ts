import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { startAutopilot } from './autopilot/autopilot.js'
import { recoverInterruptedComposition } from './composition/composeJob.js'
import { env } from './config/env.js'
import { localOnly } from './localOnly.js'
import { emailFinderRoutes } from './routes/emailFinder.js'
import { intakeRoutes } from './routes/intake.js'
import { mailRoutes } from './routes/mail.js'
import { operatorRoutes } from './routes/operator.js'
import { outboxRoutes } from './routes/outbox.js'
import { labsRoutes } from './routes/labs.js'
import { packagesRoutes } from './routes/packages.js'
import { prioritizationRoutes } from './routes/prioritization.js'
import { accessRoutes } from './routes/access.js'
import { autopilotRoutes } from './routes/autopilot.js'
import { consultationRoutes } from './routes/consultation.js'
import { demoRoutes } from './routes/demos.js'
import { proposalRoutes } from './routes/proposal.js'
import { prospectingRoutes } from './routes/prospecting.js'
import { repliesRoutes } from './routes/replies.js'
import { settingsRoutes } from './routes/settings.js'
import { statusRoutes } from './routes/status.js'
import { startInboxPolling } from './replies/inboxJob.js'
import { startEmailScheduler } from './sending/emailScheduler.js'
import { startSequenceChecks } from './sequence/sequenceJob.js'

const app = new Hono()
  .basePath('/api')
  .use(localOnly)
  .route('/access', accessRoutes)
  .route('/operator', operatorRoutes)
  .route('/status', statusRoutes)
  .route('/settings', settingsRoutes)
  .route('/intake', intakeRoutes)
  .route('/email-finder', emailFinderRoutes)
  .route('/prioritization', prioritizationRoutes)
  .route('/outbox', outboxRoutes)
  .route('/packages', packagesRoutes)
  .route('/labs', labsRoutes)
  .route('/mail', mailRoutes)
  .route('/replies', repliesRoutes)
  .route('/proposal', proposalRoutes)
  .route('/prospecting', prospectingRoutes)
  .route('/autopilot', autopilotRoutes)
  .route('/consultation', consultationRoutes)
  .route('/demos', demoRoutes)

startEmailScheduler()
startInboxPolling()
startSequenceChecks()
startAutopilot()
const recovered = recoverInterruptedComposition()
if (recovered > 0) console.info(`Se liberaron ${recovered} redacciones interrumpidas.`)

// Solo escucha en esta máquina: la operadora entra por Tailscale a través de Vite (web/vite.config.ts).
serve({ fetch: app.fetch, port: env.PRISBOTS_PORT, hostname: '127.0.0.1' }, ({ port }) => {
  console.info(`PrisBots en http://127.0.0.1:${port}`)
})
