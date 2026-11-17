/** Espejo de server/src/routes/settings.ts. */

export interface SecretView {
  configured: boolean
  hint: string | null
}

export const SECRET_FIELDS = ['crmBotPassword', 'groqKeyA', 'groqKeyB', 'groqKeyC', 'groqKeyD', 'groqKeyE', 'groqKeyF', 'braveApiKey', 'smtpPassword', 'operatorPin'] as const
export type SecretField = (typeof SECRET_FIELDS)[number]

export interface SettingsView {
  crmApiUrl: string
  crmBotEmail: string
  ollamaUrl: string
  dryRun: boolean
  emailWarmupSchedule: number[]
  assistedDailyLimit: number
  responseWeight: number
  minResponseScore: number
  smtpHost: string
  smtpPort: number
  smtpUser: string
  senderName: string
  imapHost: string
  imapPort: number
  warmupStartDate: string | null
  prospectTerms: ProspectTerm[]
  prospectZones: string[]
  prospectCity: string
  prospectRegion: string
  prospectOtherCities: string[]
  prospectHomeShare: number
  prospectDailyImports: number
  prospectBacklogTarget: number
  prospectSearchesPerRun: number
  autopilotEnabled: boolean
  autopilotIntervalMinutes: number
  crmBotPassword: SecretView
  groqKeyA: SecretView
  groqKeyB: SecretView
  groqKeyC: SecretView
  groqKeyD: SecretView
  groqKeyE: SecretView
  groqKeyF: SecretView
  braveApiKey: SecretView
  smtpPassword: SecretView
  operatorPin: SecretView
}

/** Qué se busca en Google Maps y con qué categoría del CRM se importa. */
export interface ProspectTerm {
  term: string
  category: string
}

/** Secreto: texto = reemplazar, null = quitar, ausente = no tocar. */
export interface SettingsUpdate {
  crmApiUrl?: string
  crmBotEmail?: string
  ollamaUrl?: string
  dryRun?: boolean
  emailWarmupSchedule?: number[]
  assistedDailyLimit?: number
  responseWeight?: number
  minResponseScore?: number
  smtpHost?: string
  smtpPort?: number
  smtpUser?: string
  senderName?: string
  imapHost?: string
  imapPort?: number
  prospectTerms?: ProspectTerm[]
  prospectZones?: string[]
  prospectCity?: string
  prospectRegion?: string
  prospectOtherCities?: string[]
  prospectHomeShare?: number
  prospectDailyImports?: number
  prospectBacklogTarget?: number
  prospectSearchesPerRun?: number
  autopilotEnabled?: boolean
  autopilotIntervalMinutes?: number
  crmBotPassword?: string | null
  groqKeyA?: string | null
  groqKeyB?: string | null
  groqKeyC?: string | null
  groqKeyD?: string | null
  groqKeyE?: string | null
  groqKeyF?: string | null
  braveApiKey?: string | null
  smtpPassword?: string | null
  operatorPin?: string | null
}
