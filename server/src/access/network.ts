import { networkInterfaces } from 'node:os'

/**
 * Quién puede llegar a PrisBots: este equipo y los de la red privada de Tailscale
 * (la operadora). Nada más: ni la wifi de la casa ni internet.
 * web/vite.config.ts repite isLoopback e isTailscale (el servidor de Vite no importa del servidor).
 */

/** «::ffff:100.1.2.3» → «100.1.2.3» (IPv4 dentro de IPv6, como lo entrega Node). */
function plainAddress(address: string): string {
  return address.toLowerCase().replace(/^::ffff:/, '')
}

export function isLoopback(address: string): boolean {
  const plain = plainAddress(address)
  return plain === '::1' || /^127\.\d+\.\d+\.\d+$/.test(plain)
}

/** Tailscale da a cada equipo una IP 100.64.0.0/10 (y fd7a:115c:a1e0::/48 en IPv6). */
export function isTailscale(address: string): boolean {
  const plain = plainAddress(address)
  if (plain.startsWith('fd7a:115c:a1e0:')) return true
  const match = plain.match(/^100\.(\d+)\.\d+\.\d+$/)
  const second = match ? Number(match[1]) : -1
  return second >= 64 && second <= 127
}

/** Cómo puede nombrar al equipo la operadora: su IP de Tailscale, su nombre MagicDNS (*.ts.net) o el nombre corto. */
export function isTailscaleHost(host: string): boolean {
  const name = host.toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '')
  return isTailscale(name) || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/.test(name) || /^[a-z0-9-]+$/.test(name)
}

/** La IP de Tailscale de este equipo, para decirte qué dirección darle a la operadora. */
export function ownTailscaleAddress(): string | null {
  for (const entries of Object.values(networkInterfaces())) {
    const found = entries?.find((entry) => entry.family === 'IPv4' && isTailscale(entry.address))
    if (found) return found.address
  }
  return null
}
