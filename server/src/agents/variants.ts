/**
 * Alternativas del primer mensaje (contenido/mensaje.md, «Alternativas»). Desde el 2026-11-01 se
 * prueban a la vez, por turnos entre los negocios, y nos quedamos con la que más respuestas consiga.
 */

export const MESSAGE_VARIANTS = ['A', 'B', 'C'] as const
export type MessageVariant = (typeof MESSAGE_VARIANTS)[number]

export const VARIANT_LABEL: Record<MessageVariant, string> = {
  A: 'Solo una pregunta',
  B: 'Ofrecer el boceto',
  C: 'Buscar al encargado',
}

/** La B ofrece el boceto de su página: entra cuando PrisBots sepa armarlo (Parte C del plan). */
export const ACTIVE_VARIANTS: readonly MessageVariant[] = ['A', 'C']

/** Le toca la alternativa activa con menos mensajes; si empatan, la primera. */
export function nextVariant(used: Partial<Record<MessageVariant, number>>, active: readonly MessageVariant[] = ACTIVE_VARIANTS): MessageVariant {
  return active.reduce((best, variant) => ((used[variant] ?? 0) < (used[best] ?? 0) ? variant : best), active[0] ?? 'A')
}

export function isMessageVariant(value: unknown): value is MessageVariant {
  return typeof value === 'string' && (MESSAGE_VARIANTS as readonly string[]).includes(value)
}
