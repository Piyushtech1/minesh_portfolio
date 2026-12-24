import { loadSettings } from '../server/config.js'
import { createApp } from '../server/index.js'

// Reuse the database pool in warm function instances.
let appPromise
export default async function handler(req, res) {
  if (!appPromise) {
    appPromise = createApp(loadSettings()).catch(error => {
      appPromise = undefined
      throw error
    })
  }
  try {
    const app = await appPromise
    // Vercel may preserve the original URL or pass the rewritten URL.
    if (req.url.startsWith('/api/media/')) req.url = req.url.replace('/api/media/', '/')
    return app(req, res)
  } catch {
    res.status(503).json({ error: 'Portfolio service unavailable. Check server configuration.' })
  }
}
