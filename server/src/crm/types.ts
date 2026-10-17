/** Espejo de los DTO del CRM que usa PrisBots. */

export type CrmRole = 'ADMIN' | 'OPERATOR'

export interface CrmUser {
  id: number
  name: string
  email: string
  role: CrmRole
  status: string
}

export interface CrmLoginResponse {
  accessToken: string
  tokenType: string
  expiresAt: string
  user: CrmUser
}

/** Formato único de error del CRM. */
export interface CrmErrorBody {
  status?: number
  message?: string
  fieldErrors?: Record<string, string>
}
