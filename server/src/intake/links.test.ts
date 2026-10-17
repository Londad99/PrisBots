import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanFacebook, instagramHandle, isRealWebsite } from './links.js'

test('saca el usuario de Instagram de URL normales, de login y de "@usuario"', () => {
  assert.equal(instagramHandle('https://www.instagram.com/gutierrezcoffee/?hl=es-la'), 'gutierrezcoffee')
  assert.equal(
    instagramHandle('https://www.instagram.com/accounts/login/?next=https%3A%2F%2Fwww.instagram.com%2Fdcoffee___%2F'),
    'dcoffee___',
  )
  assert.equal(instagramHandle('https://www.instagram.com/accounts/login/?next=%2Fla.espiga%2F'), 'la.espiga')
  assert.equal(instagramHandle('@LaEspiga'), 'laespiga')
  assert.equal(instagramHandle('instagram.com/p/abc123'), null)
  assert.equal(instagramHandle('https://www.instagram.com/accounts/login/'), null)
  assert.equal(instagramHandle('https://laespiga.co'), null)
})

test('distingue una web real de redes, chats y archivos compartidos', () => {
  assert.equal(isRealWebsite('https://laespiga.co'), true)
  assert.equal(isRealWebsite('linktr.ee/laespiga'), true)
  assert.equal(isRealWebsite('https://instagram.com/laespiga'), false)
  assert.equal(isRealWebsite('https://wa.me/+573000000000'), false)
  assert.equal(isRealWebsite('https://drive.google.com/file/d/x/view'), false)
})

test('descarta la página de desarrolladores de Facebook', () => {
  assert.equal(cleanFacebook('https://developers.facebook.com/docs/instagram'), null)
  assert.equal(cleanFacebook('https://www.facebook.com/LaEspiga'), 'https://www.facebook.com/LaEspiga')
})
