import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { credentials, matches, rateLimit, validateUsername } from '../auth.js'
import { httpError } from '../validation.js'

export function mountAuth(api, { auth, store, localPasswordFile }) {
  const limit = rateLimit(15)
  api.get('/session', async (req, res) => {
    const admin = await auth.current(req)
    res.json(admin ? { authenticated: true, username: admin.username } : { authenticated: false })
  })

  api.post('/login', limit, async (req, res) => {
    let admin = await store.getAdmin()
    const { username, password } = req.body || {}
    if (!await matches(admin, password) || typeof username !== 'string'
        || username.trim().toLowerCase() !== (admin.username || 'Minesh').toLowerCase()) {
      throw httpError(401, 'Incorrect username or password.')
    }
    if (!admin.passwordHash) {
      const replacement = await credentials(admin.username || 'Minesh', password)
      if (!await store.updateAdmin(admin.version, replacement)) throw httpError(409, 'Please sign in again.')
      admin = replacement
    }
    res.json(await auth.issue(admin))
  })

  api.post('/logout', async (req, res) => {
    await auth.revoke(req)
    res.json({ authenticated: false })
  })

  api.post('/password', auth.requireAdmin, limit, async (req, res) => {
    const { currentPassword, newPassword, newUsername } = req.body || {}
    const admin = res.locals.admin
    if (!await matches(admin, currentPassword)) throw httpError(400, 'Current password is incorrect.')
    const username = newUsername === undefined ? admin.username : validateUsername(newUsername)
    if (newPassword === currentPassword) throw httpError(400, 'Choose a different password.')
    if (newPassword === undefined && username === admin.username) {
      throw httpError(400, 'Choose a different username or password.')
    }
    const replacement = newPassword === undefined
      ? { username, passwordHash: admin.passwordHash, version: randomUUID() }
      : await credentials(username, newPassword)
    if (!await store.updateAdmin(admin.version, replacement)) throw httpError(401, 'Please sign in again.')
    if (newPassword !== undefined && localPasswordFile) rmSync(localPasswordFile, { force: true })
    // Every existing session is now invalid, including those open on other devices.
    await auth.revoke(req)
    res.json(await auth.issue(replacement))
  })
}
