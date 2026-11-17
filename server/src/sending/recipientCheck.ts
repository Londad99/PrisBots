import { getValue, setValue } from '../db/inbox.js'

/**
 * ¿El contacto es de verdad del negocio? Ya nos pasó: «Heladería Gladys» terminó en el Gmail de una
 * Gladys cualquiera, y «Cafetería Centro» en el Instagram del centro comercial. Un correo de Gmail,
 * Hotmail… o un usuario de Instagram que no lleva nada propio del nombre del negocio se retiene
 * hasta que alguien confirme que sí es suyo. Las direcciones con dominio propio y los WhatsApp no
 * se revisan aquí (el dominio ya lo eligió el verificador; el número viene de su ficha de Google).
 */

const FREE_MAIL = /@(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|aol|msn)\.[a-z.]+$/i

/** Palabras del rubro, de la ciudad o de relleno: no distinguen a un negocio de otro. */
const GENERIC = new Set(
  `heladeria heladerias helados helado panaderia panaderias pasteleria reposteria cafe cafeteria coffee shop restaurante
  restaurant bar comidas rapidas pizzeria grill asadero parrilla consultorio odontologico odontologica odontologia
  odontologo odontologa clinica centro dental dentista especializado salud oral estetica tienda casa sabor sabores
  gourmet food fast express market`.split(/\s+/),
)

/** Artículos y ciudades: no cuentan ni como nombre ni como rubro. */
const FILLER = new Set(
  `la el los las del and the san santa doctor doctora cucuta bogota medellin cali barranquilla bucaramanga cartagena
  colombia oficial official`.split(/\s+/),
)

/** Nombres de pila comunes: un Gmail con «gladys» no dice que sea de «Heladería Gladys». */
const FIRST_NAMES = new Set(
  `ana maria luz rosa gladys carmen martha marta luisa sandra patricia claudia diana paola andrea carolina natalia
  laura juliana daniela alejandra adriana monica liliana marcela beatriz gloria olga nubia esperanza amparo cecilia
  jose juan luis carlos jorge pedro pablo andres camilo felipe diego david daniel miguel angel manuel fernando
  ricardo hernan jaime alberto eduardo javier mario oscar rafael sergio victor william jacobo pepa lalo meche
  marisol kathy veronica`.split(/\s+/),
)

const PREFIX = 5

const normalized = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** La parte del contacto que se compara: lo de antes de la @, o el usuario de Instagram. */
function handleOf(channel: string, recipient: string): string {
  const value = normalized(recipient)
  if (channel === 'EMAIL') return value.split('@')[0] ?? ''
  return value.replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/^@/, '').replace(/[/?].*$/, '')
}

/** Lo que distingue al negocio en su nombre (sin el rubro, la ciudad ni nombres de pila). */
export function distinctiveWords(business: string): { words: string[]; onlyFirstNames: boolean; generic: string[] } {
  const named = normalized(business).split(/[^a-z0-9ñ]+/).filter((word) => word.length >= 3 && !FILLER.has(word))
  const all = named.filter((word) => !GENERIC.has(word))
  const words = all.filter((word) => !FIRST_NAMES.has(word))
  return { words, onlyFirstNames: words.length === 0 && all.length > 0, generic: named.filter((word) => GENERIC.has(word)) }
}

const matches = (handle: string, word: string) => handle.includes(word) || (word.length > PREFIX && handle.includes(word.slice(0, PREFIX)))

/** El motivo para dudar del contacto, o null si parece suyo (o no aplica). */
export function recipientDoubt(draft: { channel: string; recipient: string; business: string }, confirmed: ReadonlySet<string>): string | null {
  const isFreeMail = draft.channel === 'EMAIL' && FREE_MAIL.test(draft.recipient)
  if (!isFreeMail && draft.channel !== 'INSTAGRAM') return null
  if (confirmed.has(normalized(draft.recipient.trim()))) return null
  const handle = handleOf(draft.channel, draft.recipient)
  const { words, onlyFirstNames, generic } = distinctiveWords(draft.business)
  const what = draft.channel === 'EMAIL' ? 'El correo' : 'El Instagram'
  if (onlyFirstNames) return `${what} (${draft.recipient}) solo coincide con un nombre de persona: puede ser de otra persona. Si es del negocio, toca «Sí es su contacto».`
  // Un nombre hecho solo de rubro («Cafetería Centro»): tienen que estar todas sus palabras, no solo «centro».
  if (words.length === 0) return generic.every((word) => matches(handle, word)) ? null : `${what} (${draft.recipient}) no lleva el nombre completo del negocio: puede ser de otro lugar. Si es del negocio, toca «Sí es su contacto».`
  if (words.some((word) => matches(handle, word))) return null
  return `${what} (${draft.recipient}) no lleva el nombre del negocio: puede ser de otra persona o de otro lugar. Si es del negocio, toca «Sí es su contacto».`
}

const CONFIRMED_KEY = 'confirmed_recipients'

export function confirmedRecipients(): Set<string> {
  try {
    const saved: unknown = JSON.parse(getValue(CONFIRMED_KEY) ?? '[]')
    return new Set(Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : [])
  } catch {
    return new Set()
  }
}

/** Alguien revisó que el contacto sí es del negocio: ya no se retiene. */
export function confirmRecipient(recipient: string): void {
  const all = confirmedRecipients()
  all.add(normalized(recipient.trim()))
  setValue(CONFIRMED_KEY, JSON.stringify([...all]))
}
