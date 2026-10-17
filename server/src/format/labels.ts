import type { OrderChannel } from '../crm/types.js'

export const ORDER_CHANNEL_LABEL: Record<OrderChannel, string> = {
  PEDIDOS: 'pedidos',
  ORDENES: 'órdenes',
  CITAS: 'citas',
  RESERVAS: 'reservas',
  DELIVERY: 'domicilios',
  OTRO: 'otro',
}

export function yesNo(value: boolean | null): string {
  if (value === null) return 'sin dato'
  return value ? 'sí' : 'no'
}

/** Aproximación habitual (~4 caracteres por token); sirve para comparar formatos, no para facturar. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}
