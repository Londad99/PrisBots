import type { Channel } from '../db/leadState.js'
import type { MessageVariant } from './variants.js'
import type { Draft } from './writer.js'

/**
 * Agente 10 (código): reglas medibles de contenido/mensaje.md que no necesitan un LLM.
 * Devuelve los problemas encontrados; vacío = pasa.
 */

type Limits = Record<Exclude<Channel, 'NONE'>, { min: number; max: number }>

/** Palabras por canal y por toque (contenido/mensaje.md y contenido/seguimiento.md). Índice = número de toque. */
const FIRST_MESSAGE_LIMITS: Limits = { EMAIL: { min: 40, max: 90 }, WHATSAPP: { min: 15, max: 45 }, INSTAGRAM: { min: 15, max: 45 } }
const LIMITS_BY_TOUCH: Limits[] = [
  FIRST_MESSAGE_LIMITS,
  { EMAIL: { min: 40, max: 90 }, WHATSAPP: { min: 20, max: 55 }, INSTAGRAM: { min: 20, max: 55 } },
  { EMAIL: { min: 40, max: 90 }, WHATSAPP: { min: 20, max: 50 }, INSTAGRAM: { min: 20, max: 50 } },
  { EMAIL: { min: 25, max: 60 }, WHATSAPP: { min: 15, max: 45 }, INSTAGRAM: { min: 15, max: 45 } },
]
/** Respuesta a quien mostró interés (contenido/respuesta.md). */
const REPLY_LIMITS: Limits = { EMAIL: { min: 60, max: 150 }, WHATSAPP: { min: 40, max: 100 }, INSTAGRAM: { min: 40, max: 100 } }
/** El toque 3 es la despedida: no lleva llamada a la acción. */
const FAREWELL_TOUCH = 3
/** Margen sobre los límites de la guía: unas palabras de más o de menos no justifican reescribir. */
const WORD_TOLERANCE = 10
const MAX_SUBJECT_WORDS = 7
const SPAM_SUBJECT_WORDS = /\b(gratis|oferta|urgente|promoci[oó]n|descuento|ganar|dinero|100\s?%)\b/i
const URL_PATTERN = /(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|co|net|org|io)\b/i
const PRICE_PATTERN = /(\$\s?\d|\b\d[\d.,]*\s?(cop|pesos|usd|d[oó]lares)\b)/i
/** Palabra completa, también con tildes (\b no sirve con «ú» o «á» en los bordes). */
function words(list: string, flags = 'iu'): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(${list})(?![\\p{L}\\p{N}])`, flags)
}
/**
 * Jerga técnica que un dueño de negocio pequeño no entiende (contenido/mensaje.md, «Palabras técnicas»).
 * «Presencia Digital» no está: es el nombre de un paquete.
 */
const JARGON_PATTERN = words('landing page|landing|dominio|online|analíticas?|métricas?|e-?commerce|pasarela|24/7|seo|posicionamiento|linktr\\.?ee|linktree|visibilidad', 'giu')
/** "Solo" sobre cómo trabaja el negocio exagera: casi siempre tienen también el local o el teléfono. */
const ONLY_PATTERN = words('solo|sólo|únicamente|unicamente|nada más')
/** Tutear en todo el mensaje: estas formas indican que se le habló de "ustedes". */
const USTEDES_PATTERN = words(
  'ustedes|les (ofrecemos|escribimos|contamos|ayudamos|proponemos)|su negocio|vimos que (no )?(tienen|reciben|usan|gestionan|venden|manejan|cuentan)',
)
const TU_PATTERN = words('tienes|tendrás|tendrías|recibes|puedes|podrás|tu|tus|te')
/**
 * Llamada a la acción de contenido/mensaje.md: una consulta o llamada gratis con un ingeniero.
 * Vale en cualquier orden y repartida en dos frases («¿Agendamos una llamada con uno de nuestros
 * ingenieros? La consulta es gratis.»), y «sin costo» o «gratuita» cuentan como «gratis».
 */
/**
 * La consulta es para conocer su negocio: no se le promete mostrarle su página ni «cómo quedaría»,
 * que todavía no existe (decisión del 2026-10-28).
 */
const SHOW_PAGE_PROMISE = /c[oó]mo (quedar[ií]a|se ver[ií]a|luce)|(mostrar(te|les)|ense[ñn]ar(te|les)|te (muestre|muestro|mostramos|enseñe|enseñamos))\b[^.?!\n]{0,40}(p[aá]gina|la de\b|un dise[ñn]o)/i

export function promisesToShowThePage(body: string): boolean {
  return SHOW_PAGE_PROMISE.test(body)
}

export function offersFreeConsultation(body: string): boolean {
  return /consulta|llamada|reuni[oó]n|videollamada/i.test(body) && /gratis|gratuit|sin costo/i.test(body) && /ingenier/i.test(body)
}
/** El cierre invita a responder con una pregunta corta, no con una afirmación. */
const QUESTION_PATTERN = /¿[^?\n]{3,}\?/
/** Venderle su perfil de Google Maps a quien ya le va bien ahí. */
const MAPS_PITCH = /(configurad\w*|completo|optimizad\w*|perfil)[^.\n]{0,25}google|visible en google|m[aá]s posibilidades de que los clientes lo visiten/i
/** Supone un problema que la ficha no muestra, o reprocha: «te cuesta», «no logras», «estás perdiendo»… */
const ASSUMPTION_PATTERN = new RegExp(
  [
    /\b(?:te|le|les)\s+(?:cuesta|cuesta\s+mucho|falta)\b/.source,
    /\bno\s+(?:logras|has\s+podido|has\s+logrado|sabes)\b/.source,
    /\b(?:est[aá]s|est[aá]n)\s+perdiendo\b/.source,
    /\btienes\s+(?:problemas|dificultades)\s+para\b/.source,
  ].join('|'),
  'iu',
)
/** «Convertir esas visitas en pedidos»: no se entiende de qué visitas habla. */
const VISITS_PATTERN = /\b(?:convertir|conviertas?|convertimos)\b[^.\n]{0,30}\bvisitas\b|\bvisitas\b[^.\n]{0,30}\b(?:en|a)\s+(?:pedidos|reservas|clientes)\b/i
const RATING_MENTION = /estrellas|calificaci[oó]n|valoraci[oó]n|rese[ñn]as|\b[1-3][.,]\d\b/i
const BOT_PATTERN = /\b(soy un bot|somos bots|inteligencia artificial|asistente virtual|chatgpt)\b/i
const OPT_OUT_PATTERN = new RegExp(
  [
    /no (te|les) (volvemos|volveremos|vuelvo|volver[eé]) a (escribir|contactar)/.source,
    /no (te|les) (escribo|escribimos|escribiremos) m[aá]s/.source,
    /(prefier|dese|quier)\S*\s+(que\s+)?no\b/.source,
    /no\s+(\S+\s+){0,3}m[aá]s\s+(mensajes|contactos|correos)/.source,
    /dejar de recibir/.source,
    /si no (te|les) interesa/.source,
    /si no es de (tu|su) inter[eé]s/.source,
  ].join('|'),
  'i',
)
const OPT_OUT_EXAMPLE = '«Si prefieres que no te escribamos más, avísanos.»'
/** WhatsApp e Instagram: el primer mensaje va en 2 o 3 líneas cortas (contenido/mensaje.md). */
const CHAT_MIN_LINES = 2
/** En el chat escribe Ana (decisión del 2026-11-01); en el correo, el Equipo Prismond. */
const ANA_PATTERN = /\bsoy ana\b/i
/** Lo que desde el 2026-11-01 va solo en la respuesta: el paquete y la consulta. */
const OFFER_PATTERN = /\bpaquete\b|\bconsulta\b|\bingenier/i
const EMOJI_PATTERN = /\p{Extended_Pictographic}/gu

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

function normalized(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/**
 * Cómo se llama el negocio al hablar. El nombre de Google Maps suele traer sede, rubro o emojis
 * («Old West Steak House (Caobos)», «Casa Tinto Galería-Café»): vale la parte antes del separador
 * y sus dos primeras palabras.
 */
export function spokenNames(businessName: string): string[] {
  const clean = businessName.replace(/[^\p{L}\p{N}\s'&.,|()-]/gu, '').replace(/\s+/g, ' ').trim()
  const main = mainName(businessName)
  const firstTwo = main.split(' ').slice(0, 2).join(' ')
  return [...new Set([clean, main, firstTwo])].filter((name) => name.length >= 4)
}

/** El nombre sin sede, rubro ni emojis: lo que va antes del primer separador. */
export function mainName(businessName: string): string {
  const clean = businessName.replace(/[^\p{L}\p{N}\s'&.,|()-]/gu, '').replace(/\s+/g, ' ').trim()
  return clean.split(/\s[-|]\s|\s?\(|,/)[0]?.trim() || clean
}

/**
 * Palabras del nombre de Google Maps que no lo identifican: el rubro, la sede o artículos.
 * «Restaurante la Terraza del Porton» se saluda como «La Terraza del Portón».
 */
const GENERIC_NAME_WORDS = new Set([
  'restaurante', 'restaurant', 'panaderia', 'pasteleria', 'reposteria', 'heladeria', 'cafe', 'cafeteria', 'bar', 'bistro',
  'tienda', 'distribuidor', 'distribuidora', 'autorizado', 'comidas', 'comida', 'rapidas', 'asadero', 'pizzeria', 'parrilla',
  'sede', 'avenida', 'centro', 'calle', 'cc', 'plaza', 'cucuta', 'la', 'el', 'los', 'las', 'de', 'del', 'y', 'en',
])

/** Trozos seguidos del nombre que sirven para saludarlo: con al menos una palabra propia de 3 letras o más. */
function nameChunks(businessName: string): string[] {
  const words = normalized(mainName(businessName)).replace(/[^a-z0-9ñ&' ]+/g, ' ').split(/\s+/).filter(Boolean)
  const chunks: string[] = []
  for (let start = 0; start < words.length; start++) {
    for (let end = start + 1; end <= words.length; end++) {
      const chunk = words.slice(start, end)
      if (chunk.some((word) => word.length >= 3 && !GENERIC_NAME_WORDS.has(word)) && chunk.join(' ').length >= 4) chunks.push(chunk.join(' '))
    }
  }
  return chunks
}

/** El saludo nombra al negocio (o lo propio de su nombre, sin el rubro) o a su persona de contacto. */
export function greetsByName(body: string, businessName: string, contactName: string | null): boolean {
  const text = normalized(body)
  const words = ` ${text.replace(/[^a-z0-9ñ&' ]+/g, ' ').replace(/\s+/g, ' ')} `
  if (nameChunks(businessName).some((chunk) => words.includes(` ${chunk} `))) return true
  return [...spokenNames(businessName), contactName?.split(' ')[0] ?? null]
    .filter((name): name is string => Boolean(name && name.trim().length >= 2))
    .some((name) => text.includes(normalized(name.trim())))
}

export interface QaContext {
  businessName: string
  contactName: string | null
  /** Frase del dato de mercado citada: habla de terceros y no cuenta para el tuteo. */
  factText?: string | null
  /** 0 = primer mensaje; 1 a 3 = toques de seguimiento. */
  touch?: number
  /** Respuesta a quien mostró interés: otros límites y sin salida amable (ya nos escribió). */
  reply?: boolean
  /** Ya le va bien en Google Maps: no se le vende visibilidad ni su perfil de Maps. */
  strongGoogleMaps?: boolean
  /** Menos de 4★: no se menciona la nota. */
  lowGoogleRating?: boolean
  /** Primer mensaje: la alternativa que le tocó (la B ofrece el boceto de su página). */
  variant?: MessageVariant | null
}

/** Quién escribe y qué no va todavía: el primer mensaje y los toques solo abren la conversación. */
function conversationProblems(draft: Draft, channel: Exclude<Channel, 'NONE'>, touch: number): string[] {
  const problems: string[] = []
  if (channel === 'EMAIL' && ANA_PATTERN.test(draft.body)) problems.push('En el correo escribe el Equipo Prismond, no Ana.')
  if (channel !== 'EMAIL' && touch === 0 && !(ANA_PATTERN.test(draft.body) && /prismond/i.test(draft.body))) {
    problems.push('Empieza con «Hola, soy Ana, de Prismond».')
  }
  if (OFFER_PATTERN.test(draft.body)) {
    problems.push('No nombres el paquete ni ofrezcas la consulta: eso va cuando responda. Sigue la alternativa o el toque de la guía.')
  }
  return problems
}

export function checkDeliverability(draft: Draft, channel: Exclude<Channel, 'NONE'>, context?: QaContext): string[] {
  const problems: string[] = []
  const touch = context?.touch ?? 0
  const reply = context?.reply ?? false
  // En la respuesta ya hay conversación: puede saludar a quien escribió (que la ficha no conoce) sin nombrar al negocio.
  if (context && !reply && !greetsByName(draft.body, context.businessName, context.contactName)) {
    problems.push(`Nombra al negocio (${context.businessName})${context.contactName ? ` o a ${context.contactName}` : ''} en el saludo o en la observación.`)
  }
  // Las líneas separadas solo se exigen al primer mensaje: los toques son tan cortos que caben en una o dos.
  if (channel !== 'EMAIL' && touch === 0 && !reply && draft.body.split('\n').filter((line) => line.trim()).length < CHAT_MIN_LINES) {
    problems.push('Separa el mensaje en 2 o 3 líneas cortas, con un salto de línea entre cada parte.')
  }
  const words = countWords(draft.body)
  const { min, max } = (reply ? REPLY_LIMITS : (LIMITS_BY_TOUCH[touch] ?? FIRST_MESSAGE_LIMITS))[channel]
  if (words < min - WORD_TOLERANCE) problems.push(`Muy corto: ${words} palabras (mínimo ${min}).`)
  if (words > max + WORD_TOLERANCE) problems.push(`Muy largo: ${words} palabras (máximo ${max}).`)

  if (channel === 'EMAIL') {
    const subject = draft.subject ?? ''
    if (!subject.trim()) problems.push('Falta el asunto.')
    if (countWords(subject) > MAX_SUBJECT_WORDS) problems.push(`Asunto largo: máximo ${MAX_SUBJECT_WORDS} palabras.`)
    if (SPAM_SUBJECT_WORDS.test(subject)) problems.push('El asunto tiene una palabra que suele mandar el correo a spam.')
    if (subject.length > 3 && subject === subject.toUpperCase()) problems.push('El asunto está todo en mayúsculas.')
  }
  if (URL_PATTERN.test(draft.body)) {
    problems.push(channel === 'EMAIL' ? 'Sin enlaces en el cuerpo: la web ya va en la firma.' : 'Sin enlaces en el mensaje.')
  }
  if (PRICE_PATTERN.test(draft.body)) {
    problems.push(reply ? 'No escribas precios en el mensaje: la inversión va en la propuesta.' : 'No se mencionan precios en el primer mensaje.')
  }
  const jargon = [...new Set((draft.body.match(JARGON_PATTERN) ?? []).map((word) => word.toLowerCase()))]
  if (jargon.length > 0) {
    problems.push(`Lenguaje técnico que el dueño puede no entender: ${jargon.join(', ')}. Usa las palabras sencillas de la guía.`)
  }
  if (ONLY_PATTERN.test(draft.body)) problems.push('Quita «solo» / «únicamente»: el negocio casi siempre tiene otros canales (el local, el teléfono).')
  if (ASSUMPTION_PATTERN.test(draft.body)) {
    problems.push('No supongas problemas ni reproches («te cuesta», «no logras», «estás perdiendo»…): la ficha no lo dice. Cuenta el hecho y lo que gana.')
  }
  if (VISITS_PATTERN.test(draft.body)) {
    problems.push('No hables de «convertir visitas» en pedidos o reservas: no se entiende. Di qué ve quien te encuentra y cómo pide o reserva.')
  }
  const ownWords = context?.factText ? draft.body.replace(context.factText, '') : draft.body
  if (USTEDES_PATTERN.test(ownWords) && TU_PATTERN.test(ownWords)) {
    problems.push('Mezcla «tú» con «ustedes» (p. ej. «tienen»… «tendrás»): tutea en todo el mensaje.')
  }
  if (context?.strongGoogleMaps && MAPS_PITCH.test(draft.body)) {
    problems.push('Ya le va bien en Google Maps (buena valoración y muchas reseñas): no le ofrezcas configurar su perfil ni visibilidad en Maps. Su página debe hacer que quien lo encuentra termine yendo o pidiendo.')
  }
  if (context?.lowGoogleRating && RATING_MENTION.test(draft.body)) {
    problems.push('No menciones su calificación ni sus reseñas de Google: es baja, y abrir con eso no ayuda.')
  }
  if (BOT_PATTERN.test(draft.body)) problems.push('No se menciona que el mensaje lo escribe un bot o una IA.')
  // La B ofrece el boceto («cómo se vería la carta…»): ahí no es una promesa de la consulta.
  if (!reply && context?.variant !== 'B' && promisesToShowThePage(draft.body)) {
    problems.push('No prometas mostrarle su página ni «cómo quedaría»: todavía no existe.')
  }
  if (reply) {
    if (!offersFreeConsultation(draft.body)) problems.push('La llamada a la acción debe ofrecer la consulta inicial gratis con uno de nuestros ingenieros.')
    if (channel !== 'EMAIL' && (ANA_PATTERN.test(draft.body) || /^\s*hola\b/i.test(draft.body))) {
      problems.push('En el chat ya hay conversación: no saludes ni te presentes de nuevo, arranca respondiendo lo que dijo.')
    }
  } else {
    problems.push(...conversationProblems(draft, channel, touch))
  }
  if ((reply || touch !== FAREWELL_TOUCH) && !QUESTION_PATTERN.test(draft.body)) {
    problems.push('Cierra con una pregunta fácil de contestar, no con una afirmación.')
  }
  if (!reply && channel === 'EMAIL' && !OPT_OUT_PATTERN.test(draft.body)) {
    problems.push(`Falta la salida amable al final, por ejemplo ${OPT_OUT_EXAMPLE}`)
  }
  if ((draft.body.match(EMOJI_PATTERN) ?? []).length > 1) problems.push('Máximo un emoji.')
  if ((draft.body.match(/!/g) ?? []).length > 2) problems.push('Demasiados signos de exclamación.')
  if (/\b[A-ZÁÉÍÓÚÑ]{4,}\b(\s+\b[A-ZÁÉÍÓÚÑ]{4,}\b){2,}/.test(draft.body)) problems.push('Evita frases en mayúsculas.')
  return problems
}
