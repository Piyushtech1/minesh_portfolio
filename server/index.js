import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { initializeAdmin } from './auth.js'
import { loadSettings } from './config.js'
import { handleError, headers } from './http.js'
import { createLocalMedia, createR2Media } from './media.js'
import { createMongoStore } from './mongo.js'
import { mountRoutes } from './routes/index.js'
import { initializePortfolio } from './routes/portfolio.js'
import { createLocalStore } from './store.js'

const root = resolve(import.meta.dirname, '..')
const imagesDir = join(import.meta.dirname, 'seed', 'images')
const dist = join(root, 'dist')

export async function createApp({
  dataDir = join(root, 'data'), username = 'Minesh', initialPassword, origin = '', proxyHops = 0, cloud,
} = {}) {
  const store = cloud ? await createMongoStore(cloud.mongo) : createLocalStore({ dataDir })
  const media = cloud ? createR2Media(cloud.r2) : createLocalMedia({ dataDir, imagesDir })
  const localPasswordFile = cloud ? undefined : join(dataDir, 'initial-password.txt')

  async function close() {
    media.close()
    await store.close()
  }

  try {
    await initializeAdmin(store, { username, password: initialPassword, localPasswordFile })
    if (cloud) {
      try {
        await media.seed({ imagesDir })
      } catch {
        throw new Error('Cloudflare R2 setup failed. Check the account ID, bucket, and bucket read/write access.')
      }
    }
    await initializePortfolio(store)
    const app = express()
    app.disable('x-powered-by')
    if (proxyHops) app.set('trust proxy', proxyHops)
    app.locals.close = close
    app.locals.localPasswordFile = localPasswordFile
    app.use(headers(origin))
    mountRoutes(app, { store, media, localPasswordFile })
    if (existsSync(join(dist, 'index.html'))) {
      app.use(express.static(dist))
      app.get('/{*path}', (req, res) => res.sendFile(join(dist, 'index.html')))
    } else {
      app.get('/', (req, res) => res.json({ name: 'Minesh portfolio API', health: '/api/health' }))
    }
    app.use(handleError)
    return app
  } catch (error) {
    await close()
    throw error
  }
}

async function start() {
  const options = loadSettings({
    local: process.argv.includes('--local'),
    preview: process.argv.includes('--preview'),
  })
  const app = await createApp(options)
  const { host, port, cloud } = options
  const server = app.listen(port, host, () => {
    console.info('Portfolio server at http://' + host + ':' + port + ' (' + (cloud ? 'Atlas and R2' : 'local preview') + ')')
    const file = app.locals.localPasswordFile
    if (file && existsSync(file)) console.info('First local sign-in password: ' + file)
  })
  server.on('error', async error => {
    console.error('Unable to listen on the configured host and port.', error.code)
    process.exitCode = 1
    await app.locals.close()
  })
  const shutdown = () => server.close(() => app.locals.close())
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch(error => {
    // Never dump third-party connection errors or URLs with credentials.
    console.error(error.constructor === Error ? error.message : 'Storage startup failed. Check server configuration.')
    process.exitCode = 1
  })
}
