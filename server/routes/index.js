import express from 'express'
import { sessionAuth } from '../auth.js'
import { httpError } from '../errors.js'
import { mountAuth } from './auth.js'
import { mountMessages } from './messages.js'
import { mountNotifications } from './notifications.js'
import { mountPortfolio } from './portfolio.js'
import { mountMedia } from './media.js'

export function mountRoutes(app, { store, media, localPasswordFile }) {
  const api = express.Router()
  const auth = sessionAuth(store)
  const shared = { store, media, requireAdmin: auth.requireAdmin }
  app.use('/api', api)
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  api.get('/health', (req, res) => res.json({ ok: true }))
  mountMedia(app, { media, requireAdmin: auth.requireAdmin })
  api.use(express.json({ limit: '3mb' }))
  mountAuth(api, { auth, store, localPasswordFile })
  mountPortfolio(api, shared)
  mountMessages(api, shared)
  mountNotifications(api, shared)
  app.use('/api', () => { throw httpError(404, 'API endpoint not found.') })
}
