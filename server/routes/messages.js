import { randomUUID } from 'node:crypto'
import { rateLimit } from '../auth.js'
import { httpError, parseMessage } from '../validation.js'
import { sendInboxPush } from '../push.js'

export function mountMessages(api, { store, requireAdmin }) {
  api.post('/messages', rateLimit(10), async (req, res) => {
    await store.addMessage({
      id: randomUUID(), ...parseMessage(req.body), createdAt: new Date().toISOString(), read: false,
    })
    try {
      const admin = await store.getAdmin()
      if (admin) await sendInboxPush(store, admin.version)
    } catch {
      console.error('Inbox push delivery unavailable.')
    }
    res.json({ ok: true })
  })
  api.get('/messages', requireAdmin, async (req, res) => {
    res.json(await store.listMessages())
  })
  async function updateRead(req, res) {
    if (typeof req.body?.read !== 'boolean') throw httpError(400, 'Specify the read status.')
    const message = await store.setMessageRead(req.params.id || req.body.id, req.body.read)
    if (!message) throw httpError(404, 'Message not found.')
    res.json(message)
  }
  async function remove(req, res) {
    if (!await store.deleteMessage(req.params.id || req.body?.id)) throw httpError(404, 'Message not found.')
    res.json({ ok: true })
  }
  // Flat paths also work on hosts that do not route nested serverless URLs.
  api.patch('/message', requireAdmin, updateRead)
  api.delete('/message', requireAdmin, remove)
  api.patch('/messages/:id', requireAdmin, updateRead)
  api.delete('/messages/:id', requireAdmin, remove)
}
