import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from './index.js'

test('notification tokens only access inbox summaries and can be revoked', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'minesh-notifications-'))
  const app = await createApp({ dataDir, initialPassword: 'temporary-test-password' })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    await app.locals.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  async function request(path, method = 'GET', token, body) {
    return fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }
  assert.equal((await request('inbox-notifications', 'POST')).status, 401)
  assert.equal((await request('inbox-notifications')).status, 401)
  const login = await (await request('login', 'POST', null, {
    username: 'Minesh', password: 'temporary-test-password',
  })).json()
  const subscription = await (await request('inbox-notifications', 'POST', login.token)).json()
  assert.equal(subscription.cursor, '')
  assert.equal((await request('messages', 'GET', subscription.token)).status, 401)
  assert.equal((await request('session', 'GET', subscription.token)).status, 200)
  assert.equal((await request('messages', 'POST', null, {
    name: 'Visitor', email: 'visitor@example.com', message: 'Hello',
  })).status, 200)
  const state = await (await request('inbox-notifications', 'GET', subscription.token)).json()
  assert.equal(state.unread, 1)
  assert.ok(state.cursor)
  assert.deepEqual(Object.keys(state).sort(), ['cursor', 'unread'])
  assert.equal((await request('inbox-notifications', 'DELETE', subscription.token)).status, 200)
  assert.equal((await request('inbox-notifications', 'GET', subscription.token)).status, 401)
})
