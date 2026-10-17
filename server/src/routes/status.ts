import { Hono } from 'hono'
import {
  checkBraveKey,
  checkCrm,
  checkGroqKey,
  checkOllama,
  type CheckResult,
  type CrmCheck,
} from '../checks/connections.js'
import { getSettings } from '../settings/settingsStore.js'

export interface StatusResponse {
  dryRun: boolean
  crm: CrmCheck
  groq: { A: CheckResult; B: CheckResult; C: CheckResult }
  brave: CheckResult
  ollama: CheckResult
}

export const statusRoutes = new Hono().get('/', async (c) => {
  const settings = await getSettings()
  const [crm, groqA, groqB, groqC, brave, ollama] = await Promise.all([
    checkCrm(settings),
    checkGroqKey(settings.groqKeyA),
    checkGroqKey(settings.groqKeyB),
    checkGroqKey(settings.groqKeyC),
    checkBraveKey(settings.braveApiKey),
    checkOllama(settings.ollamaUrl),
  ])
  const body: StatusResponse = {
    dryRun: settings.dryRun,
    crm,
    groq: { A: groqA, B: groqB, C: groqC },
    brave,
    ollama,
  }
  return c.json(body)
})
