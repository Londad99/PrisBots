import { z } from 'zod'

/**
 * Solo lo que hace falta para arrancar. Credenciales y API keys se configuran
 * desde la interfaz (Ajustes) y se guardan en data/settings.json.
 */
const envSchema = z.object({
  // No se llama PORT: muchas herramientas lo definen para otros procesos (Vite incluido).
  PRISBOTS_PORT: z.coerce.number().int().positive().default(4500),
  // Puerto del `opencode serve` de la operadora (pestaña «Asistente»).
  PRISBOTS_ASSISTANT_PORT: z.coerce.number().int().positive().default(4096),
})

export const env = envSchema.parse(process.env)
