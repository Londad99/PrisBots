import { readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseDocument } from 'yaml'
import { z } from 'zod'

/**
 * Modalidades de pago y condiciones generales: paquetes/condiciones.yaml.
 * Son para el equipo (tú y la operadora); los agentes no las leen.
 */

const TERMS_FILE = fileURLToPath(new URL('../../../paquetes/condiciones.yaml', import.meta.url))

const modalitySchema = z.object({
  nombre: z.string().trim().min(1),
  queEs: z.string().trim().min(1),
  condiciones: z.string().trim().min(1),
})
const fileSchema = z.object({
  modalidades: z.array(modalitySchema).default([]),
  condiciones: z.array(z.string().trim().min(1)).default([]),
})

export interface PaymentModality {
  name: string
  whatItIs: string
  conditions: string
}

export interface CommercialTerms {
  modalities: PaymentModality[]
  conditions: string[]
}

export function parseTerms(content: string): CommercialTerms {
  const data = fileSchema.parse(parseDocument(content).toJS() ?? {})
  return {
    modalities: data.modalidades.map((item) => ({ name: item.nombre, whatItIs: item.queEs, conditions: item.condiciones })),
    conditions: data.condiciones,
  }
}

export async function loadTerms(): Promise<CommercialTerms> {
  try {
    return parseTerms(await readFile(TERMS_FILE, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { modalities: [], conditions: [] }
    throw error
  }
}

/** Reescribe las listas sobre el YAML original: el comentario de arriba se conserva. */
export function applyTermsChanges(content: string, terms: CommercialTerms): string {
  const document = parseDocument(content)
  document.set('modalidades', terms.modalities.map((item) => ({ nombre: item.name, queEs: item.whatItIs, condiciones: item.conditions })))
  document.set('condiciones', terms.conditions)
  const next = document.toString({ lineWidth: 0 })
  parseTerms(next)
  return next
}

export async function saveTerms(terms: CommercialTerms): Promise<CommercialTerms> {
  const current = await readFile(TERMS_FILE, 'utf8').catch(() => '')
  const next = applyTermsChanges(current, terms)
  await writeFile(`${TERMS_FILE}.tmp`, next, 'utf8')
  await rename(`${TERMS_FILE}.tmp`, TERMS_FILE)
  return parseTerms(next)
}
