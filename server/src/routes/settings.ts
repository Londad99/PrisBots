import { Hono } from 'hono'
import { z } from 'zod'
import { getSettings, SECRET_FIELDS, updateSettings, type SecretField, type Settings } from '../settings/settingsStore.js'

/** Los secretos nunca vuelven completos a la interfaz: solo si están puestos y, en las keys, sus 4 últimos caracteres. */
export interface SecretView {
  configured: boolean
  hint: string | null
}

export type SettingsView = Omit<Settings, SecretField> & Record<SecretField, SecretView>

function toView(settings: Settings): SettingsView {
  const secret = (value: string, showHint: boolean): SecretView => ({
    configured: value.length > 0,
    hint: value && showHint ? value.slice(-4) : null,
  })
  return {
    crmApiUrl: settings.crmApiUrl,
    crmBotEmail: settings.crmBotEmail,
    ollamaUrl: settings.ollamaUrl,
    dryRun: settings.dryRun,
    emailWarmupSchedule: settings.emailWarmupSchedule,
    assistedDailyLimit: settings.assistedDailyLimit,
    responseWeight: settings.responseWeight,
    minResponseScore: settings.minResponseScore,
    smtpHost: settings.smtpHost,
    smtpPort: settings.smtpPort,
    smtpUser: settings.smtpUser,
    senderName: settings.senderName,
    imapHost: settings.imapHost,
    imapPort: settings.imapPort,
    warmupStartDate: settings.warmupStartDate,
    prospectTerms: settings.prospectTerms,
    prospectZones: settings.prospectZones,
    prospectCity: settings.prospectCity,
    prospectRegion: settings.prospectRegion,
    prospectOtherCities: settings.prospectOtherCities,
    prospectHomeShare: settings.prospectHomeShare,
    prospectDailyImports: settings.prospectDailyImports,
    prospectBacklogTarget: settings.prospectBacklogTarget,
    prospectSearchesPerRun: settings.prospectSearchesPerRun,
    autopilotEnabled: settings.autopilotEnabled,
    autopilotIntervalMinutes: settings.autopilotIntervalMinutes,
    crmBotPassword: secret(settings.crmBotPassword, false),
    groqKeyA: secret(settings.groqKeyA, true),
    groqKeyB: secret(settings.groqKeyB, true),
    groqKeyC: secret(settings.groqKeyC, true),
    groqKeyD: secret(settings.groqKeyD, true),
    groqKeyE: secret(settings.groqKeyE, true),
    groqKeyF: secret(settings.groqKeyF, true),
    braveApiKey: secret(settings.braveApiKey, true),
    smtpPassword: secret(settings.smtpPassword, false),
    operatorPin: secret(settings.operatorPin, false),
  }
}

function isHttpUrl(value: string): boolean {
  if (!URL.canParse(value)) return false
  const { protocol } = new URL(value)
  return protocol === 'http:' || protocol === 'https:'
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** URL http(s) sin barra final; con allowEmpty, '' deja el campo sin configurar. */
const httpUrl = (allowEmpty: boolean) =>
  z
    .string()
    .trim()
    .refine((value) => (allowEmpty && value === '') || isHttpUrl(value), {
      error: 'Escribe una URL válida que empiece por http:// o https://',
    })
    .transform((url) => url.replace(/\/+$/, ''))

/** Secreto: texto = reemplazar, null = quitar, ausente = no tocar. */
const secretUpdate = z.string().trim().min(1, 'No puede estar vacío').nullable().optional()

const updateSchema = z.object({
  crmApiUrl: httpUrl(true).optional(),
  crmBotEmail: z
    .string()
    .trim()
    .refine((value) => value === '' || EMAIL_PATTERN.test(value), { error: 'Escribe un correo válido' })
    .optional(),
  ollamaUrl: httpUrl(false).optional(),
  dryRun: z.boolean().optional(),
  emailWarmupSchedule: z
    .array(z.number().int().min(0, 'No puede ser negativo').max(200, 'Máximo 200 al día'))
    .length(4, 'Indica las 4 semanas')
    .optional(),
  assistedDailyLimit: z.number().int().min(0, 'No puede ser negativo').max(100, 'Máximo 100 al día').optional(),
  // El Director solo podrá moverlo entre 20 y 80 (DISENO.md, sección 7); a mano se permite lo mismo.
  responseWeight: z.number().int().min(20, 'Mínimo 20 %').max(80, 'Máximo 80 %').optional(),
  minResponseScore: z.number().int().min(0, 'Mínimo 0').max(100, 'Máximo 100').optional(),
  prospectTerms: z
    .array(z.object({ term: z.string().trim().min(2, 'Escribe qué buscar').max(80), category: z.string().trim().min(1, 'Falta la categoría').max(120) }))
    .min(1, 'Escribe al menos un tipo de negocio')
    .max(30, 'Máximo 30 tipos de negocio')
    .optional(),
  prospectZones: z.array(z.string().trim().min(2, 'Zona demasiado corta').max(80)).max(80, 'Máximo 80 zonas').optional(),
  prospectCity: z.string().trim().min(2, 'Escribe la ciudad').max(80).optional(),
  prospectRegion: z.string().trim().max(80).optional(),
  prospectOtherCities: z
    .array(z.string().trim().regex(/^[^,]{2,60},[^,]{2,60}$/, 'Escribe «Ciudad, Departamento»'))
    .max(80, 'Máximo 80 ciudades')
    .optional(),
  prospectHomeShare: z.number().min(0, 'Entre 0 y 100 %').max(1, 'Entre 0 y 100 %').optional(),
  prospectDailyImports: z.number().int().min(0, 'No puede ser negativo').max(200, 'Máximo 200 al día').optional(),
  prospectBacklogTarget: z.number().int().min(0, 'No puede ser negativo').max(500, 'Máximo 500').optional(),
  prospectSearchesPerRun: z.number().int().min(0, 'No puede ser negativo').max(20, 'Máximo 20 por tanda').optional(),
  autopilotEnabled: z.boolean().optional(),
  autopilotIntervalMinutes: z.number().int().min(15, 'Mínimo cada 15 minutos').max(720, 'Máximo cada 12 horas').optional(),
  crmBotPassword: secretUpdate,
  groqKeyA: secretUpdate,
  groqKeyB: secretUpdate,
  groqKeyC: secretUpdate,
  groqKeyD: secretUpdate,
  groqKeyE: secretUpdate,
  groqKeyF: secretUpdate,
  braveApiKey: secretUpdate,
  smtpPassword: secretUpdate,
  operatorPin: z.string().trim().regex(/^\d{4}$/, 'El PIN son 4 números').nullable().optional(),
  smtpHost: z.string().trim().regex(/^[a-z0-9.-]+$/i, 'Escribe un servidor válido, por ejemplo smtp.hostinger.com').optional(),
  smtpPort: z.number().int().refine((port) => port === 465 || port === 587, 'Usa 465 (SSL) o 587 (STARTTLS)').optional(),
  smtpUser: z
    .string()
    .trim()
    .refine((value) => value === '' || EMAIL_PATTERN.test(value), { error: 'Escribe un correo válido' })
    .optional(),
  senderName: z.string().trim().min(1, 'Escribe el nombre del remitente').max(60, 'Máximo 60 caracteres').optional(),
  imapHost: z.string().trim().regex(/^[a-z0-9.-]+$/i, 'Escribe un servidor válido, por ejemplo imap.hostinger.com').optional(),
  imapPort: z.number().int().refine((port) => port === 993, 'Hostinger usa el puerto 993 (SSL)').optional(),
})

export const settingsRoutes = new Hono()
  .get('/', async (c) => c.json(toView(await getSettings())))
  .put('/', async (c) => {
    const parsed = updateSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {}
      for (const issue of parsed.error.issues) fieldErrors[issue.path.join('.')] ??= issue.message
      return c.json({ message: 'Hay datos inválidos', fieldErrors }, 400)
    }
    const changes: Partial<Settings> = {}
    for (const [key, value] of Object.entries(parsed.data)) {
      if (value === undefined) continue
      const isSecret = (SECRET_FIELDS as readonly string[]).includes(key)
      Object.assign(changes, { [key]: isSecret && value === null ? '' : value })
    }
    return c.json(toView(await updateSettings(changes)))
  })
