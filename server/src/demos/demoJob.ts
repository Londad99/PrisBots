import { execFile, spawn } from 'node:child_process'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { Dossier } from '../intake/dossier.js'
import { loadDossier } from '../intake/dossierLoader.js'
import { isFoodBusiness } from '../prioritization/rules.js'
import { getLogo } from '../proposal/logos.js'
import { DATA_DIR } from '../settings/settingsStore.js'
import { demoBrief, demoSlug } from './brief.js'

/**
 * «Generar demo»: crea la landing con prismond-kit (código, sin IA), le deja a OpenCode un brief
 * con los datos del negocio (DEMO.md) y lo lanza solo, en segundo plano. Gratis: OpenCode usa su
 * propio modelo. El resultado es una carpeta en ../clientes/ que se abre con `npm run dev`.
 */

const run = promisify(execFile)
/** prismond-kit está al lado de PrisBots; se puede cambiar con PRISMOND_KIT_DIR. */
export const KIT_DIR = process.env.PRISMOND_KIT_DIR ?? fileURLToPath(new URL('../../../../prismond-kit/', import.meta.url))
/** Donde new-project crea los proyectos de clientes (../clientes/ junto al kit). */
const CLIENTS_DIR = `${resolve(KIT_DIR, '..', 'clientes')}${sep}`
const DEMOS_FILE = `${DATA_DIR}demos.json`
/** OpenCode suele tardar 5 a 15 minutos; pasada media hora se da por colgado. */
const OPENCODE_TIMEOUT_MS = 30 * 60_000

export type DemoStatus = 'CREANDO' | 'INSTALANDO' | 'OPENCODE' | 'LISTA' | 'ERROR'

export interface Demo {
  id: string
  leadId: number
  business: string
  dir: string
  status: DemoStatus
  startedAt: string
  finishedAt: string | null
  error: string | null
}

export interface DemoRequest {
  leadId: number
  colors: string[]
}

async function loadDemos(): Promise<Demo[]> {
  try {
    return JSON.parse(await readFile(DEMOS_FILE, 'utf8')) as Demo[]
  } catch {
    return []
  }
}

let demos: Demo[] | null = null
export async function listDemos(): Promise<Demo[]> {
  const loaded = demos ?? markInterrupted(await loadDemos())
  demos = loaded
  return loaded
}

/**
 * Al arrancar PrisBots, una demo que estaba en marcha ya no tiene quién la termine. OpenCode
 * sigue solo aunque PrisBots se reinicie: si alcanzó a dejar DEMO-LISTA.md, la demo está lista.
 */
export function markInterrupted(list: Demo[]): Demo[] {
  return list.map((demo) => {
    if (demo.status === 'LISTA' || demo.status === 'ERROR') return demo
    const finishedAt = demo.finishedAt ?? demo.startedAt
    if (existsSync(`${demo.dir}/DEMO-LISTA.md`)) return { ...demo, status: 'LISTA', finishedAt }
    return { ...demo, status: 'ERROR', error: 'Se interrumpió porque PrisBots se reinició. Genérala de nuevo.', finishedAt }
  })
}

async function save(demo: Demo, changes: Partial<Demo>): Promise<void> {
  Object.assign(demo, changes)
  await mkdir(DATA_DIR, { recursive: true })
  await writeFile(DEMOS_FILE, JSON.stringify(await listDemos(), null, 2))
}

/** Preset del kit según el rubro: restaurante trae carta, platos y fotos de comida. */
function presetFor(dossier: Dossier): string | null {
  if (isFoodBusiness(dossier)) return 'restaurante'
  if (/hotel|hostal|glamping|alojamiento/i.test(`${dossier.category ?? ''} ${dossier.businessName}`)) return 'hotel'
  return null
}

/** Un nombre de carpeta libre en ../clientes/: demo-casa-tinto, demo-casa-tinto-2… */
function freeSlug(base: string): string {
  let slug = base
  for (let suffix = 2; existsSync(`${CLIENTS_DIR}${slug}`); suffix++) slug = `${base}-${suffix}`
  return slug
}

export async function startDemo(request: DemoRequest): Promise<Demo> {
  if (!existsSync(`${KIT_DIR}scripts/new-project.mjs`)) throw new Error(`No se encontró prismond-kit en ${KIT_DIR}.`)
  const dossier = await loadDossier(request.leadId)
  const slug = freeSlug(demoSlug(dossier.businessName))
  const demo: Demo = {
    id: slug, leadId: request.leadId, business: dossier.businessName, dir: `${CLIENTS_DIR}${slug}`, status: 'CREANDO',
    startedAt: new Date().toISOString(), finishedAt: null, error: null,
  }
  ;(await listDemos()).unshift(demo)
  await save(demo, {})
  void buildDemo(demo, dossier, request).catch((error: unknown) =>
    save(demo, { status: 'ERROR', error: error instanceof Error ? error.message : 'Error inesperado', finishedAt: new Date().toISOString() }),
  )
  return demo
}

async function buildDemo(demo: Demo, dossier: Dossier, request: DemoRequest): Promise<void> {
  const preset = presetFor(dossier)
  const args = ['scripts/new-project.mjs', 'landing', demo.id, '--name', dossier.businessName, '--no-git', ...(preset ? ['--preset', preset] : [])]
  await run(process.execPath, args, { cwd: KIT_DIR, timeout: 120_000 })

  const logo = await getLogo(demo.leadId)
  const logoFile = logo ? `public/logo-cliente.${logo.contentType === 'image/png' ? 'png' : 'jpg'}` : null
  if (logo && logoFile) await writeFile(`${demo.dir}/${logoFile}`, logo.data)
  await writeFile(`${demo.dir}/DEMO.md`, demoBrief({ dossier, colors: request.colors, logoFile, preset }))

  await save(demo, { status: 'INSTALANDO' })
  await shell('npm install --no-audit --no-fund', demo.dir, 10 * 60_000)

  await save(demo, { status: 'OPENCODE' })
  await shell('opencode run --auto "Lee DEMO.md y sigue sus instrucciones de principio a fin."', demo.dir, OPENCODE_TIMEOUT_MS)
  await save(demo, { status: 'LISTA', finishedAt: new Date().toISOString() })
}

/** Corre un comando en esa carpeta y deja su salida en demo-log.txt (para revisar si algo falla). */
function shell(command: string, cwd: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const log = createWriteStream(`${cwd}/demo-log.txt`, { flags: 'a' })
    log.write(`\n$ ${command}\n`)
    // shell: npm y opencode son .cmd en Windows.
    const child = spawn(command, { cwd, shell: true, windowsHide: true })
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.stdout.pipe(log, { end: false })
    child.stderr.pipe(log, { end: false })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      log.end()
      if (code === 0) resolve()
      else reject(new Error(`«${command.split(' ')[0]}» terminó con error (código ${code}). Revisa demo-log.txt en la carpeta de la demo.`))
    })
  })
}
