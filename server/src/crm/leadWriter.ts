import { normalizeEmail } from '../intake/dossier.js'
import { instagramHandle, instagramUrl } from '../intake/links.js'
import { crm } from './crmClient.js'
import type { CrmLead } from './types.js'

/**
 * Guarda en el CRM un correo encontrado por PrisBots.
 * El PUT del CRM reemplaza la ficha entera: se lee la versión actual y se
 * reenvían todos sus campos, cambiando solo el correo.
 */
export async function saveFoundEmail(leadId: number, email: string, note: string): Promise<'SAVED' | 'ALREADY_HAD_EMAIL'> {
  const lead = await crm.get<CrmLead>(`/api/leads/${leadId}`)
  // Si un operador lo llenó mientras buscábamos, manda el suyo.
  if (normalizeEmail(lead.email)) return 'ALREADY_HAD_EMAIL'
  await putLead(lead, { email })
  // Tipo OTRO a propósito: EMAIL haría creer al receptor que ya se le escribió.
  await crm.post(`/api/leads/${leadId}/interactions`, {
    type: 'OTRO',
    subject: 'Correo encontrado por PrisBots',
    description: note.slice(0, 5000),
  })
  return 'SAVED'
}

/**
 * Deja limpio el Instagram de la ficha: el perfil (`https://www.instagram.com/usuario/`) o nada si el
 * enlace guardado no lleva a un perfil (p. ej. «recuperar contraseña» o la cuenta de WhatsApp).
 * Devuelve el valor nuevo, o undefined si ya estaba bien.
 */
export async function cleanInstagram(leadId: number): Promise<string | null | undefined> {
  const lead = await crm.get<CrmLead>(`/api/leads/${leadId}`)
  const clean = instagramFor(lead.instagram)
  if ((lead.instagram ?? null) === clean) return undefined
  await putLead(lead, { instagram: clean })
  return clean
}

/** Quita de la ficha un Instagram que resultó ser de otro negocio (p. ej. uno con el mismo nombre en otro país). */
export async function removeInstagram(leadId: number): Promise<void> {
  const lead = await crm.get<CrmLead>(`/api/leads/${leadId}`)
  if (lead.instagram) await putLead(lead, { instagram: null })
}

/** Pone en la ficha el Instagram del negocio (el perfil limpio). */
export async function setInstagram(leadId: number, handle: string): Promise<void> {
  const lead = await crm.get<CrmLead>(`/api/leads/${leadId}`)
  await putLead(lead, { instagram: instagramUrl(handle) })
}

/** El PUT del CRM reemplaza la ficha entera: se reenvían todos sus campos con los cambios encima. */
async function putLead(lead: CrmLead, changes: { email?: string; instagram?: string | null }): Promise<void> {
  if (!lead.category || !lead.countryCode || !lead.priority) {
    throw new Error('La ficha del CRM no tiene categoría, país o prioridad; no se puede guardar sin tocar otros datos.')
  }
  await crm.put(`/api/leads/${lead.id}`, {
    businessName: lead.businessName,
    categoryId: lead.category.id,
    countryCode: lead.countryCode,
    city: lead.city,
    address: lead.address,
    website: lead.website,
    // El CRM rechaza los enlaces de Instagram que no llevan a un perfil (p. ej. la pantalla de login
    // sin ?next=): se envía el perfil limpio, o nada si el enlace no servía.
    instagram: 'instagram' in changes ? changes.instagram : instagramFor(lead.instagram),
    facebook: lead.facebook,
    tiktok: lead.tiktok,
    linkedin: lead.linkedin,
    email: changes.email ?? lead.email,
    phone: lead.phone,
    whatsapp: lead.whatsapp,
    contactName: lead.contactName,
    contactPosition: lead.contactPosition,
    description: lead.description,
    notes: lead.notes,
    ownerId: lead.owner?.id ?? null,
    priority: lead.priority,
    status: lead.status,
  })
}

function instagramFor(raw: string | null): string | null {
  const handle = instagramHandle(raw)
  return handle ? instagramUrl(handle) : null
}
