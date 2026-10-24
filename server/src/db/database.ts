import { mkdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { DATA_DIR } from '../settings/settingsStore.js'

/**
 * Estado de PrisBots en data/prisbots.db (SQLite incluido en Node, sin dependencias).
 * Las migraciones se aplican en orden al abrir; nunca se edita una ya aplicada.
 */
const MIGRATIONS: string[] = [
  `CREATE TABLE lead_state (
     lead_id         INTEGER PRIMARY KEY,
     business_name   TEXT    NOT NULL,
     stage           TEXT    NOT NULL,
     channel         TEXT    NOT NULL,
     dossier_hash    TEXT    NOT NULL,
     value_score     INTEGER,
     value_reason    TEXT,
     likely_package  TEXT,
     response_score  INTEGER,
     response_reason TEXT,
     priority_score  REAL,
     scored_at       TEXT,
     updated_at      TEXT    NOT NULL
   );
   CREATE INDEX idx_lead_state_stage ON lead_state(stage, priority_score DESC);

   CREATE TABLE lead_event (
     id      INTEGER PRIMARY KEY AUTOINCREMENT,
     lead_id INTEGER NOT NULL,
     at      TEXT    NOT NULL,
     agent   TEXT    NOT NULL,
     kind    TEXT    NOT NULL,
     detail  TEXT
   );
   CREATE INDEX idx_lead_event_lead ON lead_event(lead_id, at);

   CREATE TABLE llm_call (
     id                INTEGER PRIMARY KEY AUTOINCREMENT,
     at                TEXT    NOT NULL,
     agent             TEXT    NOT NULL,
     model             TEXT    NOT NULL,
     key_role          TEXT    NOT NULL,
     prompt_tokens     INTEGER,
     completion_tokens INTEGER,
     ok                INTEGER NOT NULL,
     error             TEXT
   );
   CREATE INDEX idx_llm_call_at ON llm_call(at);`,

  // Fase 2b: un borrador por intento de contacto, con todo lo que dijeron controles y supervisores.
  `CREATE TABLE draft (
     id          INTEGER PRIMARY KEY AUTOINCREMENT,
     lead_id     INTEGER NOT NULL,
     business    TEXT    NOT NULL,
     channel     TEXT    NOT NULL,
     recipient   TEXT    NOT NULL,
     status      TEXT    NOT NULL,
     attempts    INTEGER NOT NULL DEFAULT 0,
     package_id  TEXT,
     strategy    TEXT,
     subject     TEXT,
     body        TEXT,
     signature   TEXT,
     review      TEXT,
     history     TEXT    NOT NULL DEFAULT '[]',
     error       TEXT,
     created_at  TEXT    NOT NULL,
     updated_at  TEXT    NOT NULL,
     sent_at     TEXT
   );
   CREATE INDEX idx_draft_status ON draft(status, updated_at);
   CREATE INDEX idx_draft_lead ON draft(lead_id);`,

  // Fase 3: correos programados (hora de salida) y el Message-ID para enlazar la respuesta.
  `ALTER TABLE draft ADD COLUMN send_after TEXT;
   ALTER TABLE draft ADD COLUMN message_id TEXT;
   CREATE INDEX idx_draft_send_after ON draft(status, send_after);`,

  // Fase 4: respuestas recibidas, lista de exclusión y por dónde va la lectura del buzón.
  `CREATE TABLE inbox_message (
     id              INTEGER PRIMARY KEY AUTOINCREMENT,
     message_id      TEXT    UNIQUE,
     in_reply_to     TEXT,
     from_address    TEXT    NOT NULL,
     from_name       TEXT,
     subject         TEXT,
     received_at     TEXT    NOT NULL,
     body            TEXT,
     kind            TEXT    NOT NULL,
     channel         TEXT    NOT NULL DEFAULT 'EMAIL',
     draft_id        INTEGER,
     lead_id         INTEGER,
     business        TEXT,
     classification  TEXT,
     summary         TEXT,
     suggested_date  TEXT,
     status          TEXT    NOT NULL,
     error           TEXT,
     created_at      TEXT    NOT NULL,
     updated_at      TEXT    NOT NULL
   );
   CREATE INDEX idx_inbox_status ON inbox_message(status, received_at);
   CREATE INDEX idx_inbox_lead ON inbox_message(lead_id);

   CREATE TABLE exclusion (
     id          INTEGER PRIMARY KEY AUTOINCREMENT,
     value       TEXT    NOT NULL UNIQUE,
     lead_id     INTEGER,
     reason      TEXT    NOT NULL,
     created_at  TEXT    NOT NULL
   );

   CREATE TABLE kv (
     key    TEXT PRIMARY KEY,
     value  TEXT NOT NULL
   );`,

  // Fase 4b: toques de seguimiento (0 = primer mensaje) y el mensaje anterior del mismo hilo.
  `ALTER TABLE draft ADD COLUMN touch INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE draft ADD COLUMN parent_id INTEGER;`,

  // Fase 5b: respuesta con propuesta a quien mostró interés, y la respuesta suya que contesta.
  `ALTER TABLE draft ADD COLUMN kind TEXT NOT NULL DEFAULT 'CONTACTO';
   ALTER TABLE draft ADD COLUMN inbox_id INTEGER;`,

  // Fase 7a: cada página de Google Maps que buscó el bot prospector y qué importó.
  `CREATE TABLE prospect_search (
     id          INTEGER PRIMARY KEY AUTOINCREMENT,
     term        TEXT    NOT NULL,
     area        TEXT    NOT NULL,
     page        INTEGER NOT NULL,
     from_cache  INTEGER NOT NULL,
     results     INTEGER NOT NULL,
     imported    INTEGER NOT NULL,
     skipped     TEXT    NOT NULL,
     error       TEXT,
     created_at  TEXT    NOT NULL
   );
   CREATE INDEX idx_prospect_search_created ON prospect_search (created_at);`,

  // Fase 7b: qué decidió el bot prospector con cada negocio que importó.
  `CREATE TABLE prospect_lead (
     lead_id     INTEGER PRIMARY KEY,
     business    TEXT    NOT NULL,
     outcome     TEXT    NOT NULL,
     reason      TEXT    NOT NULL,
     level       TEXT,
     detail      TEXT    NOT NULL,
     updated_at  TEXT    NOT NULL
   );
   CREATE INDEX idx_prospect_lead_outcome ON prospect_lead (outcome, updated_at);`,

  // Versión de la guía con la que se redactó cada mensaje: el piloto retira de «Para enviar» lo viejo.
  `ALTER TABLE draft ADD COLUMN text_version INTEGER NOT NULL DEFAULT 1;
   CREATE INDEX idx_draft_text_version ON draft(status, text_version);`,
]

let database: DatabaseSync | null = null

export function db(): DatabaseSync {
  if (database) return database
  mkdirSync(DATA_DIR, { recursive: true })
  database = open(`${DATA_DIR}prisbots.db`)
  return database
}

/** Abre (o crea) una base y aplica las migraciones pendientes. ':memory:' sirve para las pruebas. */
export function open(path: string): DatabaseSync {
  const connection = new DatabaseSync(path)
  connection.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  const { user_version: applied } = connection.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let version = applied; version < MIGRATIONS.length; version++) {
    connection.exec('BEGIN')
    try {
      connection.exec(MIGRATIONS[version] ?? '')
      connection.exec(`PRAGMA user_version = ${version + 1}`)
      connection.exec('COMMIT')
    } catch (error) {
      connection.exec('ROLLBACK')
      throw error
    }
  }
  return connection
}

/** Para las pruebas: usa una base propia en lugar del archivo. */
export function useDatabase(connection: DatabaseSync): void {
  database = connection
}
