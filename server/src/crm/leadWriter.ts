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
  if (!lead.category || !lead.countryCode || !lead.priority) {
    throw new Error('La ficha del CRM no tiene categoría, país o prioridad; no se puede guardar sin tocar otros datos.')
  }

  await crm.put(`/api/leads/${leadId}`, {
    businessName: lead.businessName,
    categoryId: lead.category.id,
    countryCode: lead.countryCode,
    city: lead.city,
    address: lead.address,
    website: lead.website,
    // El CRM rechaza los enlaces de Instagram que no llevan a un perfil (p. ej. la pantalla de login
    // sin ?next=): se envía el perfil limpio, o nada si el enlace no servía.
    instagram: instagramFor(lead.instagram),
    facebook: lead.facebook,
    tiktok: lead.tiktok,
    linkedin: lead.linkedin,
    email,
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
  // Tipo OTRO a propósito: EMAIL haría creer al receptor que ya se le escribió.
  await crm.post(`/api/leads/${leadId}/interactions`, {
    type: 'OTRO',
    subject: 'Correo encontrado por PrisBots',
    description: note.slice(0, 5000),
  })
  return 'SAVED'
}

function instagramFor(raw: string | null): string | null {
  const handle = instagramHandle(raw)
  return handle ? instagramUrl(handle) : null
}
