import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from './index.js'
import { sendInboxPush } from './push.js'

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' },
})
const account = JSON.stringify({ project_id: 'test-project', client_email: 'test@test-project.iam.gserviceaccount.com', private_key: privateKey })

test('push sends a generic notification and removes unregistered devices', async () => {
  const calls = []
  const deleted = []
  const store = {
    async listPushSessions(version) {
      assert.equal(version, 'v1')
      return [{ id: 'push:one', pushToken: 'device-token' }]
    },
    async deleteSession(id) { deleted.push(id) },
  }
  await sendInboxPush(store, 'v1', {
    env: { FIREBASE_SERVICE_ACCOUNT: account },
    async fetcher(url, options) {
      calls.push([url, options])
      return url.includes('oauth2')
        ? Response.json({ access_token: 'access', expires_in: 3600 })
        : Response.json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 })
    },
  })
  assert.equal(calls.length, 2)
  const message = JSON.parse(calls[1][1].body).message
  assert.equal(message.token, 'device-token')
  assert.equal(message.data.open_inbox, 'true')
  assert.ok(message.notification.title)
  assert.deepEqual(deleted, ['push:one'])
})

test('push subscriptions require admin and scoped tokens cannot access admin', async t => {
  const old = process.env.FIREBASE_SERVICE_ACCOUNT
  const oldConfig = process.env.FIREBASE_ANDROID_CONFIG
  process.env.FIREBASE_SERVICE_ACCOUNT = account
  process.env.FIREBASE_ANDROID_CONFIG = JSON.stringify({
    project_info: { project_id: 'test-project', project_number: '123456' },
    client: [{ client_info: { mobilesdk_app_id: '1:123456:android:abc',
      android_client_info: { package_name: 'app.vercel.minesh_portfolio.manager' } }, api_key: [{ current_key: 'public-key' }] }],
  })
  const dataDir = await mkdtemp(join(tmpdir(), 'minesh-push-'))
  const app = await createApp({ dataDir, initialPassword: 'temporary-test-password' })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    if (old === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT
    else process.env.FIREBASE_SERVICE_ACCOUNT = old
    if (oldConfig === undefined) delete process.env.FIREBASE_ANDROID_CONFIG
    else process.env.FIREBASE_ANDROID_CONFIG = oldConfig
    await new Promise(resolve => server.close(resolve))
    await app.locals.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  const request = (path, method, token, body) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body && JSON.stringify(body),
  })
  const device = { pushToken: 'sample_device_token_1234567890' }
  const config = await (await request('push-config', 'GET')).json()
  assert.deepEqual(config, { applicationId: '1:123456:android:abc', senderId: '123456', apiKey: 'public-key', projectId: 'test-project' })
  assert.equal((await request('push-subscription', 'POST', null, device)).status, 401)
  const login = await (await request('login', 'POST', null, { username: 'Minesh', password: 'temporary-test-password' })).json()
  const subscription = await (await request('push-subscription', 'POST', login.token, device)).json()
  assert.ok(subscription.token)
  assert.equal((await request('messages', 'GET', subscription.token)).status, 401)
  assert.equal((await request('push-subscription/refresh', 'POST', subscription.token, device)).status, 200)
  assert.equal((await request('push-subscription', 'DELETE', subscription.token)).status, 200)
  assert.equal((await request('push-subscription/refresh', 'POST', subscription.token, device)).status, 401)
})
