import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDeliverability, countWords, greetsByName } from '../agents/deliverabilityQa.js'
import { CHECKLIST, FOCUS, feedbackFrom, MIN_SCORE, reviewSchema, type Review } from '../agents/supervisors.js'
import { loadMessageGuide, parseAngleIds, parseMarketFacts } from '../content/content.js'
import { open, useDatabase } from '../db/database.js'
import { activeDraftFor, createDraft, listDrafts, updateDraft } from '../db/drafts.js'
import type { LeadState } from '../db/leadState.js'
import { colombiaDatePlusDays } from '../execution/markSent.js'
import { remainingQuotas, selectForToday } from '../prioritization/rules.js'
import { assistedLink } from './recipient.js'

const words = (count: number) => Array.from({ length: count }, (_, index) => `palabra${index}`).join(' ')
const OPT_OUT = 'Si no es de tu interés, no te volvemos a escribir.'
/** Un mensaje de chat válido en 4 líneas con la salida amable dada. */
const chat = (optOut: string, wordCount = 60) => `Hola, equipo de La Espiga.
${words(wordCount - 15)}.
¿Te parece si agendamos una llamada corta? Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros.
${optOut}`

test('QA: aprueba un WhatsApp correcto y señala cada regla rota', () => {
  const ok = { subject: null, body: chat(OPT_OUT) }
  assert.deepEqual(checkDeliverability(ok, 'WHATSAPP', { businessName: 'La Espiga', contactName: null }), [])

  const bad = { subject: null, body: `${words(120)} visita www.prismond.com por solo $200.000 COP 😀😀 ¡¡¡` }
  const problems = checkDeliverability(bad, 'WHATSAPP')
  assert.ok(problems.some((problem) => problem.startsWith('Muy largo')))
  assert.ok(problems.some((problem) => problem.includes('enlaces')))
  assert.ok(problems.some((problem) => problem.includes('precios')))
  assert.ok(problems.some((problem) => problem.includes('emoji')))
  assert.ok(problems.some((problem) => problem.includes('salida amable')))
  assert.ok(problems.some((problem) => problem.includes('líneas cortas')))
})

test('QA: el mensaje nombra al negocio o a su contacto', () => {
  assert.equal(greetsByName('Hola, equipo de Ariza Bakery Café', 'Ariza Bakery Cafe', null), true)
  assert.equal(greetsByName('Hola, Marta. Vimos que…', 'La Espiga', 'Marta Gómez'), true)
  assert.equal(greetsByName('Hola, somos el Equipo Prismond.', 'La Espiga', null), false)
})

test('QA: reconoce las formas habituales de la salida amable', () => {
  for (const optOut of [
    'Si prefieres que no te contactemos más, avísanos.',
    'si prefieres no recibir más mensajes, avísanos.',
    'Si no es de tu interés, no te volvemos a escribir.',
    'Si no deseas más contactos, avísanos.',
  ]) {
    assert.deepEqual(checkDeliverability({ subject: null, body: chat(optOut) }, 'WHATSAPP'), [], optOut)
  }
})

test('QA: bloquea jerga técnica, «solo» y la mezcla de tú con ustedes', () => {
  const problems = checkDeliverability(
    {
      subject: null,
      body: chat('Si prefieres que no te escribamos más, avísanos.').replace(
        'Te ofrecemos',
        'Vimos que tienen linktree y venden solo por chat. Con una landing page y dominio propio tendrás más visibilidad online. Te ofrecemos',
      ),
    },
    'WHATSAPP',
  )
  assert.ok(problems.some((problem) => problem.includes('landing') && problem.includes('dominio') && problem.includes('online')))
  assert.ok(problems.some((problem) => problem.includes('«solo»')))
  assert.ok(problems.some((problem) => problem.includes('ustedes')))
  // «Paquete Presencia Digital» es el nombre del paquete, no jerga; «te» dentro de «internet» no cuenta como tuteo.
  const clean = checkDeliverability({ subject: null, body: chat(OPT_OUT).replace('Te ofrecemos', 'Con el Paquete Presencia Digital, más gente te encuentra en internet. Te ofrecemos') }, 'WHATSAPP')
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
  const body = `Hola, Marta. ${words(100)}. ¿Te parece si agendamos una llamada corta? Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros. ${OPT_OUT}`
  assert.deepEqual(checkDeliverability({ subject: 'Una idea para La Espiga', body }, 'EMAIL'), [])
  const problems = checkDeliverability({ subject: 'OFERTA GRATIS para tu negocio hoy mismo ya', body }, 'EMAIL')
  assert.ok(problems.some((problem) => problem.includes('Asunto largo')))
  assert.ok(problems.some((problem) => problem.includes('spam')))
  assert.equal(countWords('  dos   palabras '), 2)
})

test('QA: el cierre debe ser una pregunta fácil de contestar', () => {
  const withoutQuestion = `Hola, equipo de La Espiga.
${words(40)}.
Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros.
${OPT_OUT}`
  const problems = checkDeliverability(
    { subject: null, body: withoutQuestion },
    'WHATSAPP',
    { businessName: 'La Espiga', contactName: null },
  )
  assert.ok(problems.some((problem) => problem.includes('pregunta')))
  assert.deepEqual(checkDeliverability({ subject: null, body: chat(OPT_OUT) }, 'WHATSAPP', { businessName: 'La Espiga', contactName: null }), [])
})

test('los supervisores: un rechazo se convierte en correcciones concretas', () => {
  const reviews: Review[] = [
    { supervisor: 'comercial', approved: true, scores: Array(13).fill(5), comments: [] },
    { supervisor: 'marca', approved: false, scores: [5, 5, 5, MIN_SCORE - 1, 5, 5, 5, 5, 5, 5, 5, 5, 5], comments: ['Quita «el mejor de Cúcuta».'] },
  ]
  const feedback = feedbackFrom(reviews)
  assert.equal(feedback.length, 2)
  assert.ok(feedback[0]?.includes('nota 3'))
  assert.ok(feedback[1]?.includes('el mejor de Cúcuta'))
})

test('la lista de supervisores incluye las suposiciones y el esquema cuadra con ella', () => {
  const assumption = CHECKLIST.findIndex((item) => item.includes('No supone problemas')) + 1
  assert.ok(assumption > 0)
  assert.ok(FOCUS.brand.includes(assumption))
  assert.ok(CHECKLIST[4]?.includes('pregunta fácil de contestar'))
  for (const index of [...FOCUS.commercial, ...FOCUS.brand]) assert.ok(index >= 1 && index <= CHECKLIST.length)
  const scores = Array(CHECKLIST.length).fill(5)
  assert.equal(reviewSchema.safeParse({ aprobado: true, notas: scores, comentarios: [] }).success, true)
  assert.equal(reviewSchema.safeParse({ aprobado: true, notas: scores.slice(0, -1), comentarios: [] }).success, false)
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
