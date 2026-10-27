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
  /** Keys de respaldo: solo las que están configuradas. */
  groqBackups: Array<{ role: string; check: CheckResult }>
  brave: CheckResult
  ollama: CheckResult
  smtp: CheckResult
  /** SPF, DKIM, DMARC, listas negras y antigüedad del dominio del remitente (null si aún no hay remitente). */
  dns: { domain: string; checks: DnsCheck[]; ready: boolean } | null
}

export const statusRoutes = new Hono().get('/', async (c) => {
  const settings = await getSettings()
  const domain = settings.smtpUser.split('@')[1] ?? null
  const backups = (['D', 'E', 'F'] as const).filter((role) => settings[`groqKey${role}`])
  const [crm, groqA, groqB, groqC, brave, ollama, smtp, dnsChecks, backupChecks] = await Promise.all([
    checkCrm(settings),
    checkGroqKey(settings.groqKeyA),
    checkGroqKey(settings.groqKeyB),
    checkGroqKey(settings.groqKeyC),
    checkBraveKey(settings.braveApiKey),
    checkOllama(settings.ollamaUrl),
    checkSmtp(settings),
    domain ? checkDomainDns(domain) : Promise.resolve(null),
    Promise.all(backups.map((role) => checkGroqKey(settings[`groqKey${role}`]))),
  ])
  const body: StatusResponse = {
    dryRun: settings.dryRun,
    crm,
    groq: { A: groqA, B: groqB, C: groqC },
    groqBackups: backups.map((role, index) => ({ role, check: backupChecks[index] ?? { state: 'error', detail: 'Sin respuesta.' } })),
    brave,
    ollama,
    smtp,
    dns: domain && dnsChecks ? { domain, ...dnsChecks } : null,
  }
  return c.json(body)
})
