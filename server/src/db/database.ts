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
