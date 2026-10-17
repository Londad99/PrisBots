import { resolveTxt } from 'node:dns/promises'

/**
 * Registros DNS que deciden si los correos llegan a la bandeja o a spam:
 * SPF (quién puede enviar), DKIM (firma) y DMARC (qué hacer si falla).
 * Solo lectura: no cambia nada del dominio.
 */

export type DnsState = 'ok' | 'warning' | 'missing'

export interface DnsCheck {
  record: 'SPF' | 'DKIM' | 'DMARC'
  state: DnsState
  detail: string
}

/** Selectores DKIM que crea Hostinger para su correo. */
const HOSTINGER_DKIM_SELECTORS = ['hostingermail-a', 'hostingermail-b', 'hostingermail-c']
const TIMEOUT_MS = 8_000

async function txt(name: string): Promise<string[]> {
  const timeout = new Promise<string[][]>((resolve) => setTimeout(() => resolve([]), TIMEOUT_MS))
  try {
    const records = await Promise.race([resolveTxt(name), timeout])
    return records.map((chunks) => chunks.join(''))
  } catch {
    return []
  }
}

/** Funciones puras para evaluar lo que devuelve el DNS (se prueban sin red). */
export function evaluateSpf(records: string[]): DnsCheck {
  const spf = records.filter((record) => record.toLowerCase().startsWith('v=spf1'))
  if (spf.length === 0) return { record: 'SPF', state: 'missing', detail: 'No hay registro SPF.' }
  if (spf.length > 1) return { record: 'SPF', state: 'warning', detail: 'Hay más de un registro SPF: deben unirse en uno solo.' }
  const value = spf[0] ?? ''
  if (!/include:_spf\.mail\.hostinger\.com/i.test(value)) {
    return { record: 'SPF', state: 'warning', detail: `El SPF no incluye a Hostinger: ${value}` }
  }
  return { record: 'SPF', state: 'ok', detail: value }
}

export function evaluateDmarc(records: string[]): DnsCheck {
  const dmarc = records.find((record) => record.toLowerCase().startsWith('v=dmarc1'))
  if (!dmarc) return { record: 'DMARC', state: 'missing', detail: 'No hay registro DMARC.' }
  return { record: 'DMARC', state: 'ok', detail: dmarc }
}

export function evaluateDkim(found: string[]): DnsCheck {
  if (found.length === 0) return { record: 'DKIM', state: 'missing', detail: 'No se encontraron los registros DKIM de Hostinger.' }
  return { record: 'DKIM', state: 'ok', detail: `Selectores encontrados: ${found.join(', ')}` }
}

export async function checkDomainDns(domain: string): Promise<DnsCheck[]> {
  const [root, dmarc, ...dkim] = await Promise.all([
    txt(domain),
    txt(`_dmarc.${domain}`),
    ...HOSTINGER_DKIM_SELECTORS.map(async (selector) => {
      const name = `${selector}._domainkey.${domain}`
      // Hostinger publica 3 selectores; solo el activo trae la clave (los otros dicen "p=" vacío, de reserva).
      const found = (await txt(name)).some((record) => /p=[A-Za-z0-9+/]{20,}/.test(record))
      return found ? selector : null
    }),
  ])
  return [
    evaluateSpf(root as string[]),
    evaluateDkim((dkim as Array<string | null>).filter((selector): selector is string => selector !== null)),
    evaluateDmarc(dmarc as string[]),
  ]
}
