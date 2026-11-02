import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spaceBlocks } from '../agents/writer.js'
import { checkDeliverability, countWords, greetsByName, offersFreeConsultation, promisesToShowThePage } from '../agents/deliverabilityQa.js'
import { CHECKLIST, feedbackFrom, isPackageFeature, MIN_SCORE, MIN_STYLE_SCORE, reviewSchema, toReview } from '../agents/reviewer.js'
import { loadMessageGuide, parseAngleIds, parseMarketFacts } from '../content/content.js'
import { open, useDatabase } from '../db/database.js'
import { activeDraftFor, createDraft, listDrafts, recipientTakenBy, updateDraft } from '../db/drafts.js'
import type { LeadState } from '../db/leadState.js'
import { colombiaDatePlusDays } from '../execution/markSent.js'
import { remainingQuotas, selectForToday } from '../prioritization/rules.js'
import { assistedLink } from './recipient.js'

const words = (count: number) => Array.from({ length: count }, (_, index) => `palabra${index}`).join(' ')
const OPT_OUT = 'Si no es de tu interés, no te volvemos a escribir.'
const QUESTION = '¿Los pedidos te llegan por este mismo WhatsApp?'
/** Un primer mensaje de chat válido (alternativa A) en 2 líneas, firmado por Ana. */
const chat = (wordCount = 30) => `Hola, soy Ana, de Prismond 👋 ¿Hablo con La Espiga?
${words(wordCount - 18)}. ${QUESTION}`
/** Un primer correo válido, con la salida amable dada. */
const email = (optOut: string) => `Hola, equipo de La Espiga.
Somos el Equipo Prismond y ayudamos a negocios de Colombia a vender más por internet.
${words(30)}.
${QUESTION}
${optOut}`

test('QA: aprueba un WhatsApp correcto y señala cada regla rota', () => {
  const ok = { subject: null, body: chat() }
  assert.deepEqual(checkDeliverability(ok, 'WHATSAPP', { businessName: 'La Espiga', contactName: null }), [])

  const bad = { subject: null, body: `${words(120)} visita www.prismond.com por solo $200.000 COP 😀😀 ¡¡¡` }
  const problems = checkDeliverability(bad, 'WHATSAPP')
  assert.ok(problems.some((problem) => problem.startsWith('Muy largo')))
  assert.ok(problems.some((problem) => problem.includes('enlaces')))
  assert.ok(problems.some((problem) => problem.includes('precios')))
  assert.ok(problems.some((problem) => problem.includes('emoji')))
  assert.ok(problems.some((problem) => problem.includes('soy Ana')))
  assert.ok(problems.some((problem) => problem.includes('líneas cortas')))
  // El primer mensaje por chat es una pregunta de una persona: no lleva salida amable.
  assert.ok(!problems.some((problem) => problem.includes('salida amable')))
})

test('QA: el primer mensaje no presenta el paquete ni ofrece la consulta, y en el correo no escribe Ana', () => {
  const pitch = chat().replace(QUESTION, 'Con el Paquete Presencia Digital tendrías tu página. ¿Agendamos una consulta gratis con un ingeniero?')
  assert.ok(checkDeliverability({ subject: null, body: pitch }, 'WHATSAPP').some((problem) => problem.includes('No nombres el paquete')))
  const asAna = email(OPT_OUT).replace('Somos el Equipo Prismond', 'Hola, soy Ana, de Prismond')
  assert.ok(checkDeliverability({ subject: 'Una pregunta sobre La Espiga', body: asAna }, 'EMAIL').some((problem) => problem.includes('Equipo Prismond, no Ana')))
})

test('QA: la alternativa B ofrece el boceto sin que cuente como promesa de la consulta', () => {
  const offer = `Hola, soy Ana, de Prismond 👋
Hicimos un boceto de cómo se vería la carta de La Espiga en una página propia, con su logo. ¿Te lo envío por aquí? Sin compromiso.`
  const context = { businessName: 'La Espiga', contactName: null }
  assert.deepEqual(checkDeliverability({ subject: null, body: offer }, 'INSTAGRAM', { ...context, variant: 'B' }), [])
  assert.ok(checkDeliverability({ subject: null, body: offer }, 'INSTAGRAM', { ...context, variant: 'A' }).some((problem) => problem.includes('cómo quedaría')))
})

test('QA: el mensaje nombra al negocio o a su contacto', () => {
  assert.equal(greetsByName('Hola, equipo de Ariza Bakery Café', 'Ariza Bakery Cafe', null), true)
  assert.equal(greetsByName('Hola, Marta. Vimos que…', 'La Espiga', 'Marta Gómez'), true)
  assert.equal(greetsByName('Hola, somos el Equipo Prismond.', 'La Espiga', null), false)
  // El nombre de Google Maps trae sede, rubro o emojis: vale como se dice al hablar.
  assert.equal(greetsByName('Hola, equipo de Old West Steak House.', 'Old West Steak House (Caobos)', null), true)
  assert.equal(greetsByName('Hola, equipo de Casa Tinto:', 'Casa Tinto Galería-Café', null), true)
  assert.equal(greetsByName('Hola, equipo de La Panadería Pinar Del Río.', 'La Panadería Pinar Del Río 👨‍🍳🥐☕🍰', null), true)
  // Sin el rubro ni la sede: así se le habla al negocio (rechazos reales del 2026-10-28).
  assert.equal(greetsByName('Hola, equipo de La Terraza del Portón: somos…', 'Restaurante la Terraza del Porton', null), true)
  assert.equal(greetsByName('Hola, equipo de City Crem.', 'Crem Helado Distribuidor Autorizado City Crem', null), true)
  assert.equal(greetsByName('Hola, equipo de El Intercambiador.', 'Restaurante el Intercambiador', null), true)
  // Solo el rubro no cuenta como nombrarlo.
  assert.equal(greetsByName('Hola, equipo del restaurante.', 'Restaurante el Intercambiador', null), false)
})

test('QA: la consulta no promete mostrarle su página', () => {
  assert.ok(promisesToShowThePage('¿Agendamos una llamada corta para mostrarte la página? La consulta es gratis.'))
  assert.ok(promisesToShowThePage('¿Te parece si agendamos una llamada para que un ingeniero te muestre la página?'))
  assert.ok(promisesToShowThePage('¿Te gustaría ver en una llamada corta cómo quedaría la de Rancho y Leña?'))
  // Lo que la página hará por el negocio sí se puede contar.
  assert.ok(!promisesToShowThePage('Con tu propia página podrás mostrar tu carta y tus fotos a quien te busca.'))
  assert.ok(!promisesToShowThePage('¿Te parece si agendamos una llamada corta? Uno de nuestros ingenieros conoce tu negocio y te dice qué te conviene.'))
})

test('QA: la consulta gratis con un ingeniero vale en cualquier orden y con sinónimos', () => {
  assert.ok(offersFreeConsultation('¿Agendamos una llamada corta con uno de nuestros ingenieros? La consulta es gratis.'))
  assert.ok(offersFreeConsultation('¿Les parece agendar una llamada corta sin costo con uno de nuestros ingenieros?'))
  assert.ok(offersFreeConsultation('Te ofrecemos una consulta inicial gratuita con un ingeniero.'))
  assert.ok(!offersFreeConsultation('¿Agendamos una llamada corta? La consulta es gratis.'))
  assert.ok(!offersFreeConsultation('¿Hablamos con uno de nuestros ingenieros esta semana?'))
})

test('QA: reconoce las formas habituales de la salida amable del correo', () => {
  for (const optOut of [
    'Si prefieres que no te contactemos más, avísanos.',
    'si prefieres no recibir más mensajes, avísanos.',
    'Si no es de tu interés, no te volvemos a escribir.',
    'Si no deseas más contactos, avísanos.',
  ]) {
    assert.deepEqual(checkDeliverability({ subject: 'Una pregunta sobre La Espiga', body: email(optOut) }, 'EMAIL'), [], optOut)
  }
  const withoutOptOut = checkDeliverability({ subject: 'Una pregunta sobre La Espiga', body: email('') }, 'EMAIL')
  assert.ok(withoutOptOut.some((problem) => problem.includes('salida amable')))
})

test('QA: bloquea jerga técnica, «solo» y la mezcla de tú con ustedes', () => {
  const problems = checkDeliverability(
    { subject: null, body: chat().replace(QUESTION, `Vimos que tienen linktree y venden solo por chat, sin landing page ni dominio online. ${QUESTION}`) },
    'WHATSAPP',
  )
  assert.ok(problems.some((problem) => problem.includes('landing') && problem.includes('dominio') && problem.includes('online')))
  assert.ok(problems.some((problem) => problem.includes('«solo»')))
  assert.ok(problems.some((problem) => problem.includes('ustedes')))
  // «Presencia Digital» es el nombre de un paquete, no jerga; «te» dentro de «internet» no cuenta como tuteo.
  const named = checkDeliverability({ subject: null, body: chat().replace(QUESTION, `Presencia Digital. ${QUESTION}`) }, 'WHATSAPP')
  assert.ok(!named.some((problem) => problem.includes('técnico')))
  const clean = checkDeliverability({ subject: null, body: chat().replace(QUESTION, `Más gente te encuentra en internet. ${QUESTION}`) }, 'WHATSAPP')
  assert.deepEqual(clean, [])
})

test('el priorizador no gasta el cupo en negocios con respuesta muy baja', () => {
  const lead = (leadId: number, responseScore: number): LeadState => ({
    leadId, businessName: `N${leadId}`, stage: 'PUNTUADO', channel: 'EMAIL', dossierHash: 'h', valueScore: 90, valueReason: null,
    likelyPackage: null, responseScore, responseReason: null, priorityScore: 70, scoredAt: 'x', updatedAt: 'x',
  })
  const selection = selectForToday([lead(1, 35), lead(2, 60)], { email: 5, assisted: 0 }, 40)
  assert.deepEqual([...selection.entries()].sort(), [[1, 'EN_ESPERA'], [2, 'SELECCIONADO']])
})

test('QA: el asunto del correo es corto y sin palabras de spam', () => {
  const body = email(OPT_OUT)
  assert.deepEqual(checkDeliverability({ subject: 'Una idea para La Espiga', body }, 'EMAIL'), [])
  const problems = checkDeliverability({ subject: 'OFERTA GRATIS para tu negocio hoy mismo ya', body }, 'EMAIL')
  assert.ok(problems.some((problem) => problem.includes('Asunto largo')))
  assert.ok(problems.some((problem) => problem.includes('spam')))
  assert.equal(countWords('  dos   palabras '), 2)
})

test('QA: el cierre debe ser una pregunta fácil de contestar', () => {
  const withoutQuestion = `Hola, soy Ana, de Prismond. Vi que La Espiga tiene muy buenas reseñas.
${words(15)}. Los pedidos te llegan por este mismo WhatsApp.`
  const problems = checkDeliverability(
    { subject: null, body: withoutQuestion },
    'WHATSAPP',
    { businessName: 'La Espiga', contactName: null },
  )
  assert.ok(problems.some((problem) => problem.includes('pregunta')))
  assert.deepEqual(checkDeliverability({ subject: null, body: chat() }, 'WHATSAPP', { businessName: 'La Espiga', contactName: null }), [])
})

test('el revisor: decide el código por las notas y lo inventado, y el rechazo da correcciones concretas', () => {
  const perfect = Array(CHECKLIST.length).fill(5)
  assert.equal(toReview({ inventado: [], notas: perfect, comentarios: [] }).approved, true)

  const lowScore = toReview({ inventado: [], notas: perfect.map((score, index) => (index === 3 ? MIN_STYLE_SCORE - 1 : score)), comentarios: ['Di qué pide una panadería, no «más ventas».'] })
  assert.equal(lowScore.approved, false)
  const feedback = feedbackFrom(lowScore)
  assert.equal(feedback.length, 2)
  assert.ok(feedback[0]?.includes('nota 2'))
  assert.ok(feedback[1]?.includes('panadería'))

  // Enfoque, beneficio, tono y cierre aprueban con 3; no inventar, no reprochar y sin precios piden 4.
  assert.equal(toReview({ inventado: [], notas: perfect.map((score, index) => ([2, 3, 4, 5].includes(index) ? 3 : score)), comentarios: [] }).approved, true)
  assert.equal(toReview({ inventado: [], notas: perfect.map((score, index) => (index === 1 ? MIN_SCORE - 1 : score)), comentarios: [] }).approved, false)
  assert.equal(toReview({ inventado: [], notas: perfect.map((score, index) => (index === 3 ? 2 : score)), comentarios: ['a', 'b', 'c', 'd', 'e'] }).comments.length, 3)

  // Con todo en 5, una frase inventada igual rechaza.
  const invented = toReview({ inventado: ['tienes más de 2.000 seguidores'], notas: perfect, comentarios: [] })
  assert.equal(invented.approved, false)
  assert.ok(feedbackFrom(invented).some((item) => item.includes('2.000 seguidores')))
})

test('la lista del revisor cubre las suposiciones y el cierre, y el esquema cuadra con ella', () => {
  assert.ok(CHECKLIST.some((item) => item.includes('No supone problemas')))
  assert.ok(CHECKLIST.some((item) => item.includes('pregunta fácil de contestar')))
  const scores = Array(CHECKLIST.length).fill(5)
  assert.equal(reviewSchema.safeParse({ notas: scores }).success, true)
  assert.equal(reviewSchema.safeParse({ inventado: [], notas: scores.slice(0, -1), comentarios: [] }).success, false)
})

test('la guía define los ángulos y el estratega lee sus ids', async () => {
  assert.deepEqual(parseAngleIds(await loadMessageGuide()), ['vitrina', 'empleado', 'busqueda', 'pedidos', 'clientes'])
  assert.deepEqual(parseAngleIds('# Guía sin ángulos'), ['vitrina', 'empleado', 'busqueda', 'pedidos', 'clientes'])
})

test('datos de mercado: lista vacía por defecto y error claro si el formato es malo', () => {
  assert.deepEqual(parseMarketFacts('# Datos\n```yaml\ndatos: []\n```'), [])
  assert.throws(() => parseMarketFacts('```yaml\ndatos:\n  - id: x\n    dato: corto\n```'), /formato inválido/)
})

test('enlace de WhatsApp con el mensaje escrito y perfil de Instagram', () => {
  assert.equal(
    assistedLink({ channel: 'WHATSAPP', recipient: '573001234567', body: 'Hola, ¿cómo están?' }),
    'https://wa.me/573001234567?text=Hola%2C%20%C2%BFc%C3%B3mo%20est%C3%A1n%3F',
  )
  assert.equal(assistedLink({ channel: 'INSTAGRAM', recipient: 'laespiga', body: 'x' }), 'https://www.instagram.com/laespiga/')
  assert.equal(assistedLink({ channel: 'EMAIL', recipient: 'a@b.co', body: 'x' }), null)
})

test('los seguimientos usan la fecha de Colombia', () => {
  // 02:00 UTC del 17 es todavía 16 en Colombia: el día 3 es el 19.
  assert.equal(colombiaDatePlusDays(3, new Date('2026-10-17T02:00:00Z')), '2026-10-19')
})

test('cupos: se descuenta lo enviado hoy y lo que ya está en la bandeja', () => {
  const used = [{ channel: 'EMAIL' as const }, { channel: 'WHATSAPP' as const }, { channel: 'INSTAGRAM' as const }]
  assert.deepEqual(remainingQuotas({ email: 10, assisted: 2 }, used), { email: 9, assisted: 0 })
})

test('el priorizador no toca negocios en curso y deja los aplazados al final', () => {
  const state = (leadId: number, stage: LeadState['stage'], priority: number): LeadState => ({
    leadId, businessName: `N${leadId}`, stage, channel: 'WHATSAPP', dossierHash: 'h', valueScore: 1, valueReason: null,
    likelyPackage: null, responseScore: 1, responseReason: null, priorityScore: priority, scoredAt: 'x', updatedAt: 'x',
  })
  const selection = selectForToday(
    [state(1, 'APLAZADO', 99), state(2, 'PUNTUADO', 50), state(3, 'LISTO_PARA_ENVIAR', 90), state(4, 'CONTACTADO', 95)],
    { email: 0, assisted: 1 },
  )
  assert.deepEqual([...selection.entries()].sort(), [[1, 'EN_ESPERA'], [2, 'SELECCIONADO']])
})

test('borradores: uno activo por negocio y se listan por estado', () => {
  useDatabase(open(':memory:'))
  const draft = createDraft(5, 'La Espiga', 'WHATSAPP', '573001234567')
  assert.equal(activeDraftFor(5)?.id, draft.id)
  updateDraft({ ...draft, status: 'APROBADO', body: 'Hola', attempts: 1 })
  assert.equal(listDrafts(['APROBADO'])[0]?.body, 'Hola')
  updateDraft({ ...draft, status: 'ENVIADO', sentAt: new Date().toISOString() })
  assert.equal(activeDraftFor(5), null)
})

test('el mensaje lleva una línea en blanco entre cada parte', () => {
  assert.equal(spaceBlocks('Hola, equipo:\nSomos Prismond.\r\n\n\n  ¿Hablamos?  '), 'Hola, equipo:\n\nSomos Prismond.\n\n¿Hablamos?')
})

test('revisor: lo que trae el paquete no cuenta como inventado; un dato del negocio sí', () => {
  assert.equal(isPackageFeature('horario'), true)
  assert.equal(isPackageFeature('reservar'), true)
  assert.equal(isPackageFeature('una página que muestra tu carta y tu horario'), true)
  assert.equal(isPackageFeature('abren de 8 a 5'), false)
  assert.equal(isPackageFeature('tu carta de postres caseros de la abuela'), false)
  assert.equal(isPackageFeature('tienen 3 sedes'), false)
  const perfect = CHECKLIST.map(() => 5)
  assert.equal(toReview({ inventado: ['horario', 'reservar'], notas: perfect, comentarios: [] }).approved, true)
  assert.equal(toReview({ inventado: ['tienen 3 sedes'], notas: perfect, comentarios: [] }).approved, false)
})

test('el mismo negocio dos veces en el CRM: no se le escribe dos veces a la misma dirección', () => {
  useDatabase(open(':memory:'))
  const first = createDraft(97, 'Heladería Boquitas', 'EMAIL', 'boquitascucuta@gmail.com')
  updateDraft({ ...first, status: 'PROGRAMADO', body: 'Hola', attempts: 1 })
  assert.equal(recipientTakenBy('BoquitasCucuta@gmail.com', 83, ['PROGRAMADO', 'ENVIADO'])?.leadId, 97)
  assert.equal(recipientTakenBy('boquitascucuta@gmail.com', 97, ['PROGRAMADO', 'ENVIADO']), null)
  assert.equal(recipientTakenBy('boquitascucuta@gmail.com', 83, ['ENVIADO']), null)
})
