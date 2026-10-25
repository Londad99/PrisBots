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
  /** Creación: el redactor decide el enfoque y escribe en la misma llamada (desde el 2026-10-25). */
  writer: 'openai/gpt-oss-120b',
  /** Revisor único: otra familia que el redactor (no pasa por alto sus mismos errores) y otro cupo del día. */
  reviewer: 'qwen/qwen3.8-27b',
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
  /** Hace el trabajo de Ollama cuando está apagado: pequeño y con su propio cupo en Groq. */
  ollamaFallback: 'openai/gpt-oss-20b',
} as const
