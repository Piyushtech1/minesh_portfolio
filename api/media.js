import { cloudSettings } from '../server/config.js'
import { createR2Media, mediaType } from '../server/media.js'

// Keep media requests independent of the database and the portfolio function.
let media

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).end()
  }
  const file = req.query?.file
  if (typeof file !== 'string' || !mediaType('uploads', file)) {
    return res.status(404).end()
  }
  try {
    media ||= createR2Media(cloudSettings(process.env).cloud.r2)
    const url = await media.signedRead('uploads', file, { head: req.method === 'HEAD' })
    res.setHeader('Location', url)
    return res.status(302).end()
  } catch {
    return res.status(503).end()
  }
}
