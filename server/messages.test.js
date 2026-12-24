import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from './index.js'

test('inbox messages can be marked read, unread and deleted through flat API routes', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'minesh-messages-'))
  const app = await createApp({ dataDir, initialPassword: 'temporary-test-password' })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    await app.locals.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  let token = ''
  async function request(path, method = 'GET', body) {
    return fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }
  await request('messages', 'POST', { name: 'Test', email: 'test@example.com', message: 'Hello' })
  assert.equal((await request('message', 'PATCH', { id: 'unknown', read: true })).status, 401)
  token = (await (await request('login', 'POST', { username: 'Minesh', password: 'temporary-test-password' })).json()).token
  const [message] = await (await request('messages')).json()
  assert.equal(message.read, false)
  assert.equal((await (await request('message', 'PATCH', { id: message.id, read: true })).json()).read, true)
  assert.equal((await (await request('messages')).json())[0].read, true)
  assert.equal((await (await request('message', 'PATCH', { id: message.id, read: false })).json()).read, false)
  assert.equal((await request('message', 'DELETE', { id: message.id })).status, 200)
  assert.deepEqual(await (await request('messages')).json(), [])
})
