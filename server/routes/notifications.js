import { createHash, randomBytes } from 'node:crypto'
import { httpError } from '../errors.js'
import { pushConfigured, serviceAccount } from '../push.js'

// Notification tokens cannot authenticate to the admin API.
function tokenId(token) {
  return 'notify:' + createHash('sha256').update(token).digest('hex')
}

function readToken(req) {
  return req.get('authorization')?.match(/^Bearer ([a-zA-Z0-9_-]{43})$/)?.[1]
}

async function summary(store) {
  const messages = await store.listMessages()
  const latest = messages[0]
  return {
    cursor: latest ? latest.createdAt + ':' + latest.id : '',
    unread: messages.filter(message => !message.read).length,
  }
}

export function mountNotifications(api, { store, requireAdmin }) {
  function validPushToken(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_:.-]{20,4096}$/.test(value)) {
      throw httpError(400, 'Invalid device registration.')
    }
    return value
  }

  // Only public Android SDK options are returned. The service account stays on the server.
  api.get('/push-config', (req, res) => {
    try {
      const account = serviceAccount()
      const config = JSON.parse(process.env.FIREBASE_ANDROID_CONFIG)
      const client = config.client?.find(item =>
        item.client_info?.android_client_info?.package_name === 'app.vercel.minesh_portfolio.manager')
      const options = {
        applicationId: client?.client_info?.mobilesdk_app_id,
        senderId: config.project_info?.project_number,
        apiKey: client?.api_key?.[0]?.current_key,
        projectId: config.project_info?.project_id,
      }
      if (options.projectId !== account.project_id || Object.values(options).some(value => !value)) throw new Error()
      res.json(options)
    } catch {
      throw httpError(503, 'Firebase Android push setup is incomplete.')
    }
  })

  api.post('/push-subscription', requireAdmin, async (req, res) => {
    if (!pushConfigured()) throw httpError(503, 'Push notifications are not configured on the server.')
    serviceAccount()
    const pushToken = validPushToken(req.body?.pushToken)
    const token = randomBytes(32).toString('base64url')
    await store.createSession({
      id: 'push:' + createHash('sha256').update(token).digest('hex'),
      version: res.locals.admin.version, pushToken, expiresAt: new Date(Date.now() + 365 * 86400000),
    })
    res.json({ token })
  })

  async function pushSession(req) {
    const token = readToken(req)
    const id = token && 'push:' + createHash('sha256').update(token).digest('hex')
    const session = id && await store.getSession(id)
    const admin = session && await store.getAdmin()
    if (!session || session.expiresAt <= new Date() || !admin || session.version !== admin.version) {
      throw httpError(401, 'Enable push notifications again.')
    }
    return id
  }

  api.patch('/push-subscription', async (req, res) => {
    const id = await pushSession(req)
    if (!await store.updatePushToken(id, validPushToken(req.body?.pushToken))) throw httpError(404, 'Registration not found.')
    res.json({ ok: true })
  })
  api.post('/push-subscription/refresh', async (req, res) => {
    const id = await pushSession(req)
    if (!await store.updatePushToken(id, validPushToken(req.body?.pushToken))) throw httpError(404, 'Registration not found.')
    res.json({ ok: true })
  })
  api.delete('/push-subscription', async (req, res) => {
    await store.deleteSession(await pushSession(req))
    res.json({ ok: true })
  })

  api.post('/inbox-notifications', requireAdmin, async (req, res) => {
    const token = randomBytes(32).toString('base64url')
    const state = await summary(store)
    await store.createSession({
      id: tokenId(token), version: res.locals.admin.version,
      expiresAt: new Date(Date.now() + 90 * 86400000),
    })
    res.json({ token, ...state })
  })

  async function notificationSession(req) {
    const token = readToken(req)
    const session = token && await store.getSession(tokenId(token))
    const admin = session && await store.getAdmin()
    if (!session || session.expiresAt <= new Date() || !admin || session.version !== admin.version) {
      throw httpError(401, 'Enable inbox notifications again.')
    }
    return tokenId(token)
  }

  api.get('/inbox-notifications', async (req, res) => {
    await notificationSession(req)
    res.json(await summary(store))
  })

  api.delete('/inbox-notifications', async (req, res) => {
    const id = await notificationSession(req)
    await store.deleteSession(id)
    res.json({ ok: true })
  })
}
