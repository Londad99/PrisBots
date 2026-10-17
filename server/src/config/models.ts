/**
 * Modelo de cada agente. Se cambian aquí sin tocar el código de los agentes.
 * Catálogo de Groq revisado el 2026-10-17 con las keys del proyecto.
 */
export const MODELS = {
  /** Verificador del buscador de contacto: decide si un correo es del negocio. Usa razonamiento. */
  contactVerifier: 'openai/gpt-oss-120b',
  /** Analistas de la priorización: familias distintas para no compartir sesgos. */
  valueAnalyst: 'openai/gpt-oss-120b',
  responseAnalyst: 'qwen/qwen3.8-27b',
} as const
