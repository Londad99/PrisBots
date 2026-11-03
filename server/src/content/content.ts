import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { z } from 'zod'
import { crm } from '../crm/crmClient.js'

/**
 * Contenido editable que usan el redactor y los supervisores: PrisBots/contenido/.
 * Se lee en cada uso, así que editarlo no exige reiniciar nada.
 */

const CONTENT_DIR = fileURLToPath(new URL('../../../contenido/', import.meta.url))

export async function loadMessageGuide(): Promise<string> {
  return (await readFile(`${CONTENT_DIR}mensaje.md`, 'utf8')).trim()
}

export async function loadConsultationGuide(): Promise<string> {
  return (await readFile(`${CONTENT_DIR}consulta.md`, 'utf8')).trim()
}

/** Ángulos de la guía, en orden. Si el dueño borra la lista, se usan estos. */
export const DEFAULT_ANGLE_IDS = ['vitrina', 'empleado', 'busqueda', 'pedidos', 'clientes'] as const

/** Los ids de la lista «Ángulos» de contenido/mensaje.md: líneas «- `id`: …». */
export function parseAngleIds(guide: string): string[] {
  const section = guide.match(/## Ángulos[^\n]*\n([\s\S]*?)(?=\n## |$)/i)?.[1] ?? ''
  const ids = [...section.matchAll(/^\s*-\s*`([a-z0-9-]+)`/gim)].map((match) => match[1] ?? '')
  return ids.filter(Boolean).length > 0 ? ids.filter(Boolean) : [...DEFAULT_ANGLE_IDS]
}

export async function loadFollowUpGuide(): Promise<string> {
  return (await readFile(`${CONTENT_DIR}seguimiento.md`, 'utf8')).trim()
}

export async function loadReplyGuide(): Promise<string> {
  return (await readFile(`${CONTENT_DIR}respuesta.md`, 'utf8')).trim()
}

/** Una respuesta tipo para la operadora (contenido/respuestas-rapidas.md). */
export interface QuickReply {
  title: string
  /** Cómo se registra en «Respuestas», tal como lo escribió el dueño. */
  registerAs: string | null
  /** El texto para copiar. */
  reply: string
  note: string
}

/** Cada «## Título» con su línea «Regístrala como:», el texto en citas (`>`) y lo demás como nota. */
export function parseQuickReplies(markdown: string): QuickReply[] {
  return markdown
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [title = '', ...lines] = section.split(/\r?\n/)
      const registerAs = lines.map((line) => line.match(/^Regístrala como:\s*(.+)$/i)?.[1]?.trim()).find(Boolean) ?? null
      const reply = lines.filter((line) => line.startsWith('>')).map((line) => line.replace(/^>\s?/, '')).join('\n').trim()
      const note = lines
        .filter((line) => !line.startsWith('>') && !/^Regístrala como:/i.test(line))
        .join('\n')
        .trim()
      return { title: title.trim(), registerAs, reply, note }
    })
    .filter((item) => item.title && item.reply)
}

export async function loadQuickReplies(): Promise<QuickReply[]> {
  return parseQuickReplies(await readFile(`${CONTENT_DIR}respuestas-rapidas.md`, 'utf8').catch(() => ''))
}

const marketFactSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  dato: z.string().min(10),
  corto: z.string().min(10).optional(),
  fuente: z.string().min(3),
  url: z.url(),
  paquetes: z.array(z.string()).min(1),
})

export type MarketFact = z.infer<typeof marketFactSchema>

export class ContentError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ContentError'
  }
}

/** Datos con cifras que se pueden citar: el bloque yaml de datos-de-mercado.md. */
export function parseMarketFacts(markdown: string): MarketFact[] {
  const block = markdown.match(/```yaml\r?\n([\s\S]*?)```/)?.[1]
  if (block === undefined) return []
  const parsed = z.object({ datos: z.array(marketFactSchema).default([]) }).safeParse(parse(block) ?? {})
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
    throw new ContentError(`datos-de-mercado.md tiene un formato inválido (${problems}).`)
  }
  return parsed.data.datos
}

export async function loadMarketFacts(): Promise<MarketFact[]> {
  try {
    return parseMarketFacts(await readFile(`${CONTENT_DIR}datos-de-mercado.md`, 'utf8'))
  } catch (error) {
    if (error instanceof ContentError) throw error
    return []
  }
}

/** La frase del dato que se cita según el canal: la corta en WhatsApp e Instagram, si existe. */
export function citedFact(fact: MarketFact, channel: 'EMAIL' | 'WHATSAPP' | 'INSTAGRAM'): string {
  return channel !== 'EMAIL' && fact.corto ? fact.corto : fact.dato
}

export function marketFactsForPrompt(facts: MarketFact[]): string {
  if (facts.length === 0) return 'No hay datos de mercado aprobados: el mensaje no lleva cifras.'
  return facts.map((fact) => `- [${fact.id}] ${fact.dato} (Fuente: ${fact.fuente}) · paquetes: ${fact.paquetes.join(', ')}`).join('\n')
}

interface CrmCompany {
  name: string
  email: string | null
  phone: string | null
  website: string | null
}

/** Web y WhatsApp de Prismond, de los datos de la empresa en el CRM. */
export async function companyContact(): Promise<{ website: string; phone: string | null }> {
  const company = await crm.get<CrmCompany>('/api/company').catch(() => null)
  const website = (company?.website ?? 'www.prismond.com').replace(/^https?:\/\//, '').replace(/\/$/, '')
  return { website, phone: company?.phone ?? null }
}

/** Firma del correo con los datos de la empresa del CRM. */
export async function emailSignature(): Promise<string> {
  const { website, phone } = await companyContact()
  return ['Equipo Prismond', website, phone ? `WhatsApp: ${phone}` : null].filter(Boolean).join('\n')
}
