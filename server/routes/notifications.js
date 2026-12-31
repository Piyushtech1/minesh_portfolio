import { createHash, randomBytes } from 'node:crypto'
import { httpError } from '../errors.js'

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
