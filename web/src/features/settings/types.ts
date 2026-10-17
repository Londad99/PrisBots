/** Espejo de server/src/routes/settings.ts. */

export interface SecretView {
  configured: boolean
  hint: string | null
}

export const SECRET_FIELDS = ['crmBotPassword', 'groqKeyA', 'groqKeyB', 'groqKeyC', 'braveApiKey'] as const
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
  crmBotPassword: SecretView
  groqKeyA: SecretView
  groqKeyB: SecretView
  groqKeyC: SecretView
  braveApiKey: SecretView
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
  crmBotPassword?: string | null
  groqKeyA?: string | null
  groqKeyB?: string | null
  groqKeyC?: string | null
  braveApiKey?: string | null
}
