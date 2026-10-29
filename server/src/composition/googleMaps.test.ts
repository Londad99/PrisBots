import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDeliverability } from '../agents/deliverabilityQa.js'
import { aboutGoogleMaps } from '../agents/strategist.js'
import { parseGoogleMaps } from '../intake/dossier.js'

test('lee la valoración y las reseñas de Google Maps, y sabe cuándo ya le va bien', () => {
  assert.deepEqual(parseGoogleMaps('Importado de Google Maps.\nValoración: 4.5 (539 reseñas)'), { rating: 4.5, reviews: 539, level: 'FUERTE', strong: true })
  assert.deepEqual(parseGoogleMaps('Valoración: 4,7 (85 reseñas)'), { rating: 4.7, reviews: 85, level: 'EN_CAMINO', strong: false })
  assert.equal(parseGoogleMaps('Valoración: 4.9 (8 reseñas)').level, 'BAJO')
  assert.equal(parseGoogleMaps('Valoración: 3.6 (420 reseñas)').level, 'NOTA_BAJA')
  assert.deepEqual(parseGoogleMaps(null), { rating: null, reviews: null, level: null, strong: false })
})

// El mensaje real de La Dolce Vita (4,5 estrellas, 539 reseñas): le ofrecía Google Maps.
const dolceVita = [
  'Hola, equipo de La Dolce Vita Delicatessen, somos el Equipo Prismond y ayudamos a negocios de Colombia a vender más por internet.',
  'Vimos que no tienes página web y que en Google Maps tienes una valoración de 4.5 con 539 reseñas.',
  'Con el Paquete Presencia Digital tendrás tu propia página web con botón de WhatsApp, tu negocio bien configurado en Google Maps y gestión de redes el primer mes.',
  'Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros. Si prefieres que no te escribamos más, avísanos.',
].join('\n')

test('a quien ya le va bien en Google Maps no se le vende Google Maps', () => {
  const context = { businessName: 'La Dolce Vita Delicatessen', contactName: null }
  const pitch = (strongGoogleMaps: boolean) =>
    checkDeliverability({ subject: null, body: dolceVita }, 'INSTAGRAM', { ...context, strongGoogleMaps }).filter((p) => p.includes('Google Maps'))
  assert.equal(pitch(true).length, 1)
  assert.equal(pitch(false).length, 0)
  const better = dolceVita.replace('tu negocio bien configurado en Google Maps', 'tu carta en línea para que quien te encuentra pida')
  assert.equal(checkDeliverability({ subject: null, body: better }, 'INSTAGRAM', { ...context, strongGoogleMaps: true }).filter((p) => p.includes('Google Maps')).length, 0)
})

test('con nota baja no se menciona la calificación', () => {
  const body = 'Hola, equipo de Café Uno. Vimos que tienes 3,6 estrellas en Google. ¿Te parece si agendamos una llamada corta? Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros. Si prefieres que no te escribamos más, avísanos.'
  const problems = checkDeliverability({ subject: null, body }, 'INSTAGRAM', { businessName: 'Café Uno', contactName: null, lowGoogleRating: true })
  assert.ok(problems.some((problem) => problem.includes('calificación')))
})

// Mensajes reales que el dueño encontró en «Para enviar» (2026-10-24).
const vivant = [
  'Hola, equipo de VIVANT Restaurant Café.',
  'Vimos que no tienes página web y que en Google Maps tienes 4,7 estrellas con 252 reseñas.',
  'Con nuestro Paquete Presencia Digital tendrás tu propia página web con botón de WhatsApp, tu negocio bien configurado en Google y tus redes gestionadas, para que conviertas esas visitas en pedidos y reservas.',
  'Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros.',
].join('\n')
const nonnaPan = 'Hola, equipo de NonnaPan. Vimos que no tienes página web propia y que en Google Maps tienes 4,6 estrellas con 106 reseñas, pero te cuesta convertir esas visitas en pedidos o reservas.'

test('QA: rechaza el mensaje real de VIVANT por el ángulo de las visitas', () => {
  const problems = checkDeliverability({ subject: null, body: vivant }, 'INSTAGRAM', {
    businessName: 'VIVANT Restaurant Café', contactName: null, strongGoogleMaps: true,
  })
  assert.ok(problems.some((problem) => problem.includes('convertir visitas')))
  assert.ok(problems.some((problem) => problem.includes('Google Maps')))
})

test('QA: rechaza el mensaje real de NonnaPan por suponer un problema', () => {
  const problems = checkDeliverability({ subject: null, body: nonnaPan }, 'WHATSAPP', {
    businessName: 'NonnaPan', contactName: null, strongGoogleMaps: true,
  })
  assert.ok(problems.some((problem) => problem.includes('No supongas problemas')))
  assert.ok(problems.some((problem) => problem.includes('convertir visitas')))
})

test('QA: un mensaje bueno de un negocio FUERTE pasa sin falsos positivos', () => {
  const body = [
    'Hola, equipo de NonnaPan, somos el Equipo Prismond y ayudamos a negocios de Colombia a vender más por internet.',
    'Vimos que no tienes página web propia y que en Google Maps tienes 4,6 estrellas con 106 reseñas: ya tienes la confianza de tu barrio.',
    'Con el Paquete Presencia Digital tendrás tu propia página con tu carta, tus fotos, tu horario y cómo llegar, para que quien te encuentre pida por WhatsApp el pan del desayuno la noche anterior.',
    '¿Te parece si agendamos una llamada corta esta semana? En la consulta inicial, que es gratis, uno de nuestros ingenieros conoce cómo trabajas y te dice qué le conviene a NonnaPan.',
    'Si prefieres que no te escribamos más, avísanos.',
  ].join('\n')
  const problems = checkDeliverability(
    { subject: 'Tu carta en internet, NonnaPan', body },
    'EMAIL',
    { businessName: 'NonnaPan', contactName: null, strongGoogleMaps: true },
  )
  assert.deepEqual(problems, [])
})

test('reconoce los datos de mercado que hablan de Google Maps', () => {
  assert.equal(aboutGoogleMaps({ id: 'a', dato: 'Según Google, un negocio con su perfil completo en Google Maps…', fuente: 'Google', url: 'https://x.co', paquetes: ['p'] }), true)
  assert.equal(aboutGoogleMaps({ id: 'b', dato: 'Las compras en línea crecieron un 19,9 % en Colombia.', fuente: 'CCCE', url: 'https://x.co', paquetes: ['p'] }), false)
})
