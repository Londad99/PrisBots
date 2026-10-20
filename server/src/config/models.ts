/**
 * Modelo de cada agente. Se cambian aquí sin tocar el código de los agentes.
 * Catálogo de Groq revisado el 2026-10-17 con las keys del proyecto.
 */
export const MODELS = {
  /** Verificador del buscador de correo: decide si un correo es del negocio. Usa razonamiento. */
  emailVerifier: 'openai/gpt-oss-120b',
  /** Analistas de la priorización: familias distintas para no compartir sesgos. */
  valueAnalyst: 'openai/gpt-oss-120b',
  responseAnalyst: 'qwen/qwen3.8-27b',
  /** Creación (fase 2b). */
  strategist: 'openai/gpt-oss-120b',
  writer: 'openai/gpt-oss-120b',
  /** Controles: otra familia que el redactor, para no pasar por alto sus mismos errores. */
  factChecker: 'qwen/qwen3.8-27b',
  /** Supervisores: nunca la misma familia ni la misma key. */
  commercialSupervisor: 'openai/gpt-oss-120b',
  brandSupervisor: 'qwen/qwen3.8-27b',
  /** Corrector local (Ollama). Si no está descargado, se usa el de respaldo. */
  localCorrector: 'qwen3:14b',
  localCorrectorFallback: 'qwen3:8b',
  /** Clasificador de respuestas (fase 4): tarea sencilla, el 8b basta y es rápido. */
  replyClassifier: 'qwen3:8b',
  replyClassifierFallback: 'qwen3:14b',
  /** Bot prospector (fase 7b): el filtro de rubro es local; analista y supervisor, de familias distintas. */
  businessFilter: 'qwen3:8b',
  businessFilterFallback: 'qwen3:14b',
  researchAnalyst: 'openai/gpt-oss-120b',
  researchSupervisor: 'qwen/qwen3.8-27b',
} as const
