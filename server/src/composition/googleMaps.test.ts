import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDeliverability } from '../agents/deliverabilityQa.js'
import { aboutGoogleMaps } from '../agents/strategist.js'
import { parseGoogleMaps } from '../intake/dossier.js'

test('lee la valoración y las reseñas de Google Maps, y sabe cuándo ya le va bien', () => {
  assert.deepEqual(parseGoogleMaps('Importado de Google Maps.\nValoración: 4.5 (539 reseñas)'), { rating: 4.5, reviews: 539, strong: true })
  assert.deepEqual(parseGoogleMaps('Valoración: 4,7 (85 reseñas)'), { rating: 4.7, reviews: 85, strong: false })
  assert.deepEqual(parseGoogleMaps('Valoración: 3.6 (420 reseñas)'), { rating: 3.6, reviews: 420, strong: false })
  assert.deepEqual(parseGoogleMaps(null), { rating: null, reviews: null, strong: false })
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

test('reconoce los datos de mercado que hablan de Google Maps', () => {
  assert.equal(aboutGoogleMaps({ id: 'a', dato: 'Según Google, un negocio con su perfil completo en Google Maps…', fuente: 'Google', url: 'https://x.co', paquetes: ['p'] }), true)
  assert.equal(aboutGoogleMaps({ id: 'b', dato: 'Las compras en línea crecieron un 19,9 % en Colombia.', fuente: 'CCCE', url: 'https://x.co', paquetes: ['p'] }), false)
})
