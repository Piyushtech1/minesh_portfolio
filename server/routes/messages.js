import { randomUUID } from 'node:crypto'
import { rateLimit } from '../auth.js'
import { httpError, parseMessage } from '../validation.js'

export function mountMessages(api, { store, requireAdmin }) {
  api.post('/messages', rateLimit(10), async (req, res) => {
    await store.addMessage({
      id: randomUUID(), ...parseMessage(req.body), createdAt: new Date().toISOString(), read: false,
    })
    res.json({ ok: true })
  })
  api.get('/messages', requireAdmin, async (req, res) => {
    res.json(await store.listMessages())
  })
  api.patch('/messages/:id', requireAdmin, async (req, res) => {
    if (typeof req.body?.read !== 'boolean') throw httpError(400, 'Specify the read status.')
    const message = await store.setMessageRead(req.params.id, req.body.read)
    if (!message) throw httpError(404, 'Message not found.')
    res.json(message)
  })
  api.delete('/messages/:id', requireAdmin, async (req, res) => {
    if (!await store.deleteMessage(req.params.id)) throw httpError(404, 'Message not found.')
    res.json({ ok: true })
  })
}
