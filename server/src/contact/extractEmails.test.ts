import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  decodeCloudflareEmail,
  extractEmailsFromHtml,
  extractEmailsFromText,
  findContactLinks,
  isUsableEmail,
} from './extractEmails.js'
import { isSocialUrl, normalizeWebsite } from './pageFetcher.js'

const emails = (found: Array<{ email: string }>) => found.map((item) => item.email).sort()

test('encuentra correos en texto, mailto, entidades y escritos con [arroba]', () => {
  const html = `
    <footer>Escríbenos: Ventas@LaEspiga.co.
      <a href="mailto:gerencia%40laespiga.co?subject=Hola">Gerencia</a>
      pedidos&#64;laespiga.co · info [arroba] laespiga [punto] co
    </footer>`
  assert.deepEqual(emails(extractEmailsFromHtml(html)), [
    'gerencia@laespiga.co', 'info@laespiga.co', 'pedidos@laespiga.co', 'ventas@laespiga.co',
  ])
})

test('decodifica los correos protegidos por Cloudflare', () => {
  // "a@b.co" cifrado con la clave 0x42
  const key = 0x42
  const encoded = key.toString(16) + [...'a@b.co'].map((char) => (char.charCodeAt(0) ^ key).toString(16).padStart(2, '0')).join('')
  assert.equal(decodeCloudflareEmail(encoded), 'a@b.co')
  assert.deepEqual(emails(extractEmailsFromHtml(`<span data-cfemail="${encoded}">[email protected]</span>`)), ['a@b.co'])
})

test('descarta falsos positivos', () => {
  assert.equal(isUsableEmail('logo@2x.png'), false)
  assert.equal(isUsableEmail('noreply@negocio.co'), false)
  assert.equal(isUsableEmail('123abc@sentry.wixpress.com'), false)
  assert.equal(isUsableEmail('tu@example.com'), false)
  assert.equal(isUsableEmail('ventas@negocio.co'), true)
})

test('guarda el texto de alrededor como contexto', () => {
  const [found] = extractEmailsFromText('Panadería La Espiga, Medellín. Pedidos: ventas@laespiga.co')
  assert.ok(found?.context.includes('Panadería La Espiga'))
})

test('sigue solo enlaces de contacto del mismo sitio', () => {
  const html = `<a href="/contactenos">Contacto</a><a href="https://otro.com/contacto">x</a>
    <a href="/productos">P</a><a href="nosotros.html#equipo">N</a>`
  assert.deepEqual(findContactLinks(html, 'https://laespiga.co/'), [
    'https://laespiga.co/contactenos', 'https://laespiga.co/nosotros.html',
  ])
})

test('normaliza la web y rechaza redes y direcciones locales', () => {
  assert.equal(normalizeWebsite('laespiga.co'), 'https://laespiga.co/')
  assert.equal(normalizeWebsite('http://192.168.1.10/admin'), null)
  assert.equal(normalizeWebsite('localhost:4500'), null)
  assert.equal(isSocialUrl('https://www.instagram.com/laespiga'), true)
  assert.equal(isSocialUrl('https://laespiga.co'), false)
})
