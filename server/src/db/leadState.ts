import { db } from './database.js'

/** Etapas de un negocio dentro de PrisBots (DISENO.md, sección 8). */
export type LeadStage =
  | 'SIN_CANAL'
  | 'PUNTUADO'
  | 'SELECCIONADO'
  | 'EN_ESPERA'
  | 'EN_REDACCION'
  | 'LISTO_PARA_ENVIAR'
  | 'APLAZADO'
  | 'CONTACTADO'
  | 'DESCARTADO'
  // Fase 4: lo que pasó después del primer mensaje.
  | 'RESPONDIO'
  | 'MAS_ADELANTE'
  | 'NO_INTERESADO'
  | 'BAJA'
  | 'REBOTADO'
  // Fase 4b: le toca un toque de seguimiento / terminó la secuencia sin respuesta.
  | 'SEGUIMIENTO_PENDIENTE'
  | 'SIN_RESPUESTA'
  // Fase 5b: respondió con interés o una pregunta; falta redactar la respuesta con la propuesta.
  | 'POR_RESPONDER'
export type Channel = 'EMAIL' | 'WHATSAPP' | 'INSTAGRAM' | 'NONE'

export interface LeadState {
  leadId: number
  businessName: string
  stage: LeadStage
  channel: Channel
  dossierHash: string
  valueScore: number | null
  valueReason: string | null
  likelyPackage: string | null
  responseScore: number | null
  responseReason: string | null
  priorityScore: number | null
  scoredAt: string | null
  updatedAt: string
}

interface Row {
  lead_id: number
  business_name: string
  stage: LeadStage
  channel: Channel
  dossier_hash: string
  value_score: number | null
  value_reason: string | null
  likely_package: string | null
  response_score: number | null
  response_reason: string | null
  priority_score: number | null
  scored_at: string | null
  updated_at: string
}

function fromRow(row: Row): LeadState {
  return {
    leadId: row.lead_id,
    businessName: row.business_name,
    stage: row.stage,
    channel: row.channel,
    dossierHash: row.dossier_hash,
    valueScore: row.value_score,
    valueReason: row.value_reason,
    likelyPackage: row.likely_package,
    responseScore: row.response_score,
    responseReason: row.response_reason,
    priorityScore: row.priority_score,
    scoredAt: row.scored_at,
    updatedAt: row.updated_at,
  }
}

export function getLeadState(leadId: number): LeadState | null {
  const row = db().prepare('SELECT * FROM lead_state WHERE lead_id = ?').get(leadId) as Row | undefined
  return row ? fromRow(row) : null
}

export function listLeadStates(): LeadState[] {
  const rows = db()
    .prepare('SELECT * FROM lead_state ORDER BY priority_score IS NULL, priority_score DESC, lead_id')
    .all() as unknown as Row[]
  return rows.map(fromRow)
}

export function saveLeadState(state: LeadState): void {
  db()
    .prepare(
      `INSERT INTO lead_state (lead_id, business_name, stage, channel, dossier_hash, value_score, value_reason,
         likely_package, response_score, response_reason, priority_score, scored_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(lead_id) DO UPDATE SET
         business_name = excluded.business_name, stage = excluded.stage, channel = excluded.channel,
         dossier_hash = excluded.dossier_hash, value_score = excluded.value_score, value_reason = excluded.value_reason,
         likely_package = excluded.likely_package, response_score = excluded.response_score,
         response_reason = excluded.response_reason, priority_score = excluded.priority_score,
         scored_at = excluded.scored_at, updated_at = excluded.updated_at`,
    )
    .run(
      state.leadId, state.businessName, state.stage, state.channel, state.dossierHash, state.valueScore,
      state.valueReason, state.likelyPackage, state.responseScore, state.responseReason, state.priorityScore,
      state.scoredAt, state.updatedAt,
    )
}

/** Registro de lo que hizo cada agente con cada negocio: la interfaz muestra el recorrido. */
export function logLeadEvent(leadId: number, agent: string, kind: string, detail?: unknown): void {
  db()
    .prepare('INSERT INTO lead_event (lead_id, at, agent, kind, detail) VALUES (?, ?, ?, ?, ?)')
    .run(leadId, new Date().toISOString(), agent, kind, detail === undefined ? null : JSON.stringify(detail))
}

export interface LlmCallRecord {
  agent: string
  model: string
  keyRole: string
  promptTokens: number | null
  completionTokens: number | null
  ok: boolean
  error: string | null
}

export interface TokenUse {
  at: string
  keyRole: string
  tokens: number
}

/** Llamadas a un modelo desde una fecha, con sus tokens, en orden: para el cupo del día de cada key. */
export function tokenUseSince(model: string, sinceIso: string): TokenUse[] {
  return db()
    .prepare(
      `SELECT at, key_role AS keyRole, COALESCE(prompt_tokens, 0) + COALESCE(completion_tokens, 0) AS tokens
       FROM llm_call WHERE model = ? AND at >= ? ORDER BY at`,
    )
    .all(model, sinceIso) as unknown as TokenUse[]
}

export function logLlmCall(call: LlmCallRecord): void {
  db()
    .prepare(
      `INSERT INTO llm_call (at, agent, model, key_role, prompt_tokens, completion_tokens, ok, error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      new Date().toISOString(), call.agent, call.model, call.keyRole, call.promptTokens, call.completionTokens,
      call.ok ? 1 : 0, call.error,
    )
}
