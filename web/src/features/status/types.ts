/** Espejo de server/src/routes/status.ts y server/src/checks/connections.ts. */

export type CheckState = 'ok' | 'missing' | 'error'

export interface CheckResult {
  state: CheckState
  detail: string
}

export interface CrmCheck extends CheckResult {
  user: { name: string; email: string; role: 'ADMIN' | 'OPERATOR' } | null
  roleOk: boolean
}

export interface StatusResponse {
  dryRun: boolean
  crm: CrmCheck
  groq: { A: CheckResult; B: CheckResult; C: CheckResult }
  groqBackups: Array<{ role: string; check: CheckResult }>
  brave: CheckResult
  ollama: CheckResult
  smtp: CheckResult
  dns: {
    domain: string
    checks: Array<{ record: DnsRecord; state: 'ok' | 'warning' | 'missing'; detail: string }>
    /** Listo para correos en frío: nada falta, no está en listas negras y no es un dominio nuevo. */
    ready: boolean
  } | null
}

export const CHECK_STATE_META: Record<CheckState, { label: string; tone: string }> = {
  ok: { label: 'Conectado', tone: 'green' },
  missing: { label: 'Sin configurar', tone: 'gray' },
  error: { label: 'Error', tone: 'red' },
}

export type DnsRecord = 'SPF' | 'DKIM' | 'DMARC' | 'LISTAS_NEGRAS' | 'ANTIGUEDAD'

export const DNS_RECORD_LABEL: Record<DnsRecord, string> = {
  SPF: 'SPF',
  DKIM: 'DKIM',
  DMARC: 'DMARC',
  LISTAS_NEGRAS: 'Listas negras',
  ANTIGUEDAD: 'Antigüedad',
}
