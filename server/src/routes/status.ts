import { Hono } from 'hono'
import {
  checkBraveKey,
  checkCrm,
  checkGroqKey,
  checkOllama,
  checkSmtp,
  type CheckResult,
  type CrmCheck,
} from '../checks/connections.js'
import { checkDomainDns, type DnsCheck } from '../mail/dnsChecks.js'
import { getSettings } from '../settings/settingsStore.js'

export interface StatusResponse {
  dryRun: boolean
  crm: CrmCheck
  groq: { A: CheckResult; B: CheckResult; C: CheckResult }
  brave: CheckResult
  ollama: CheckResult
  smtp: CheckResult
  /** SPF, DKIM y DMARC del dominio del remitente (null si aún no hay remitente). */
  dns: { domain: string; checks: DnsCheck[] } | null
}

export const statusRoutes = new Hono().get('/', async (c) => {
  const settings = await getSettings()
  const domain = settings.smtpUser.split('@')[1] ?? null
  const [crm, groqA, groqB, groqC, brave, ollama, smtp, dnsChecks] = await Promise.all([
    checkCrm(settings),
    checkGroqKey(settings.groqKeyA),
    checkGroqKey(settings.groqKeyB),
    checkGroqKey(settings.groqKeyC),
    checkBraveKey(settings.braveApiKey),
    checkOllama(settings.ollamaUrl),
    checkSmtp(settings),
    domain ? checkDomainDns(domain) : Promise.resolve(null),
  ])
  const body: StatusResponse = {
    dryRun: settings.dryRun,
    crm,
    groq: { A: groqA, B: groqB, C: groqC },
    brave,
    ollama,
    smtp,
    dns: domain && dnsChecks ? { domain, checks: dnsChecks } : null,
  }
  return c.json(body)
})
