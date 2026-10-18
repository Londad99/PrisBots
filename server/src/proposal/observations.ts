/**
 * «Lo que vimos» en la propuesta, dicho al dueño: las observaciones del estratega están en
 * tercera persona y a veces copian la ficha («Web: no registrada»). Aquí se pasan a frases
 * naturales en tú, sin enlaces. Lo que no se puede decir bien se omite. Función pura.
 */

const NO_WEBSITE = 'Todavía no tienes página web propia'

const VERBS: Record<string, string> = {
  recibe: 'recibes',
  depende: 'dependes',
  tiene: 'tienes',
  usa: 'usas',
  utiliza: 'utilizas',
  publica: 'publicas',
  vende: 'vendes',
  cuenta: 'cuentas',
  ofrece: 'ofreces',
  sabe: 'sabes',
  atiende: 'atiendes',
  muestra: 'muestras',
}

// Jerga o juicios que el estratega a veces deja y que al dueño no le dicen nada (o le molestan).
const PLAIN_WORDS: Array<[RegExp, string]> = [
  [/,?\s*(y )?decide a ciegas/i, ''],
  // «Solo» exagera (casi siempre tienen también el local o el teléfono): la misma regla que el QA de los mensajes.
  [/\s(solo|sólo|exclusivamente|únicamente)(?=\s)/gi, ''],
  [/sin datos de (tráfico|visitas)( ni origen de clientes)?/gi, 'sin saber cuánta gente te visita'],
  [/\s*con (WooCommerce|WordPress|Shopify|Wix)\b/gi, ''],
  [/,?\s*dificultando la experiencia (móvil|en el celular)/gi, ', y en el celular cuesta usarla'],
  [/el diseño es anticuado/gi, 'el diseño se puede renovar'],
]

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function ownerObservation(raw: string): string | null {
  let text = raw
    .replace(/\s*\(?https?:\/\/\S+\)?/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.;]+$/, '')
  if (text.length === 0) return null

  // Sin web: la frase más común, con su versión cuidada (y el linktr.ee si lo menciona).
  if (/^(p[aá]gina )?(web|sitio)( web)?\s*:/i.test(text) || /\bno tiene (una )?(p[aá]gina|sitio|web)\b/i.test(text)) {
    if (/:/.test(text) && !/no (registrad|tiene)|ninguna|sin /i.test(text)) return null
    return /linktr/i.test(text) ? `${NO_WEBSITE}; hoy usas un linktr.ee` : NO_WEBSITE
  }
  // Cualquier otro «Campo: valor» copiado de la ficha no se lee bien: se omite.
  if (/^[\p{L} ]{2,30}:/u.test(text)) return null

  for (const [pattern, replacement] of PLAIN_WORDS) text = text.replace(pattern, replacement)
  text = text
    .replace(/\blo (encuentran|clasifica|visitan?|buscan|conocen|recomiendan|siguen)\b/gi, 'te $1')
    .replace(/\bSus\b/g, 'Tus')
    .replace(/\bsus\b/g, 'tus')
    .replace(/\bSu\b/g, 'Tu')
    .replace(/\bsu\b/g, 'tu')
  const match = text.match(/^(no )?(\p{L}+)\b/iu)
  const verb = match?.[2]?.toLowerCase()
  if (match && verb && VERBS[verb]) text = `${match[1] ?? ''}${VERBS[verb]}${text.slice(match[0].length)}`
  return capitalize(text)
}

export function ownerObservations(observations: string[]): string[] {
  return [...new Set(observations.map(ownerObservation).filter((item): item is string => item !== null))]
}
