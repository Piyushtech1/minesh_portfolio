import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from './index.js'

async function setup(t) {
  const dataDir = mkdtempSync(join(tmpdir(), 'minesh-test-'))
  const app = await createApp({ dataDir, initialPassword: '' })
  const server = app.listen(0, '127.0.0.1')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    await app.locals.close()
    rmSync(dataDir, { recursive: true, force: true })
  })
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const passwordFile = join(dataDir, 'initial-password.txt')
  const password = readFileSync(passwordFile, 'utf8').trim()
  let token = ''
  async function request(path, method = 'GET', data, status = 200, headers = {}) {
    const result = await fetch(base + '/api/' + path, {
      method,
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', ...headers },
      body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
    })
    const json = await result.json()
    assert.equal(result.status, status, json.error)
    if (result.ok && json.token) token = json.token
    if (result.ok && path === 'logout') token = ''
    return json
  }
  const login = (value = password, status = 200) =>
    request('login', 'POST', { username: 'minesh', password: value }, status)
  return { base, dataDir, passwordFile, password, request, login }
}

test('private endpoints, sign-in, password change, logout and rate limiting', async t => {
  const { base, request, login, password, passwordFile } = await setup(t)
  assert.equal((await request('session')).authenticated, false)
  await request('messages', 'GET', undefined, 401)
  await request('portfolio', 'PUT', {}, 401)
  await request('upload', 'POST', {}, 401)
  await request('login', 'POST', {}, 403, { origin: 'https://example.com' })
  await login('incorrect', 401)
  await login()
  assert.equal((await request('session')).authenticated, true)
  const newPassword = 'test password change'
  await request('password', 'POST', { currentPassword: 'incorrect', newPassword }, 400)
  await request('password', 'POST', { currentPassword: password, newPassword })
  assert.equal(existsSync(passwordFile), false)
  assert.equal((await request('session')).authenticated, true)
  await request('logout', 'POST')
  assert.equal((await request('session')).authenticated, false)
  await login(password, 401)
  await login(newPassword)
  let limited = false
  for (let i = 0; i < 16; i++) {
    const response = await fetch(base + '/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Minesh', password: 'incorrect' }),
    })
    if (response.status === 429) { limited = true; break }
    assert.equal(response.status, 401)
  }
  assert.equal(limited, true)
})

test('contact form validates input and saves messages for the admin inbox', async t => {
  const { request, login, dataDir } = await setup(t)
  const message = { name: 'Sam', email: 'sam@example.com', message: 'Design enquiry' }
  await request('messages', 'POST', { ...message, email: 'bad' }, 400)
  await request('messages', 'POST', message)
  await login()
  const [saved] = await request('messages')
  assert.equal(saved.message, message.message)
  assert.equal(saved.read, false)
  const path = 'messages/' + saved.id
  await request(path, 'PATCH', { read: true })
  assert.equal(JSON.parse(readFileSync(join(dataDir, 'messages.json')))[0].read, true)
  await request(path, 'DELETE')
  assert.deepEqual(await request('messages'), [])
})

test('portfolio edits persist, invalid media and social URLs are rejected', async t => {
  const { request, login, dataDir } = await setup(t)
  const portfolio = await request('portfolio')
  await login()
  portfolio.profile.role = 'Designer'
  const saved = await request('portfolio', 'PUT', portfolio)
  assert.deepEqual(JSON.parse(readFileSync(join(dataDir, 'portfolio.json'))), saved)
  portfolio.profile.instagram = 'javascript:void(0)'
  await request('portfolio', 'PUT', portfolio, 400)
  portfolio.profile.instagram = ''
  portfolio.profile.portrait = '/images/../data/admin.json'
  await request('portfolio', 'PUT', portfolio, 400)
  assert.deepEqual(await request('portfolio'), saved)
})

test('uploaded media is type-checked and can be downloaded publicly', async t => {
  const { base, request, login } = await setup(t)
  await login()
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
  await request('upload', 'POST', gif, 415, { 'Content-Type': 'image/jpeg' })
  const { url } = await request('upload', 'POST', gif, 200, { 'Content-Type': 'image/gif' })
  const response = await fetch(base + url)
  assert.equal(response.headers.get('content-type'), 'image/gif')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), gif)
  const pdf = Buffer.from('%PDF-1.7\n%%EOF')
  const cv = await request('upload', 'POST', pdf, 200, { 'Content-Type': 'application/pdf' })
  const file = await fetch(base + cv.url)
  assert.match(file.headers.get('content-disposition'), /^attachment/)
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), pdf)
})
