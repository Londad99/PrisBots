import { z } from 'zod'

/**
 * Solo lo que hace falta para arrancar. Credenciales y API keys se configuran
 * desde la interfaz (Ajustes) y se guardan en data/settings.json.
 */
const envSchema = z.object({
  // No se llama PORT: muchas herramientas lo definen para otros procesos (Vite incluido).
  PRISBOTS_PORT: z.coerce.number().int().positive().default(4500),
})

export const env = envSchema.parse(process.env)
