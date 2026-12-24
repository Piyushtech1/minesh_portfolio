import { randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import express from 'express'
import { byteLimit, mediaType, uploadExtension } from '../media.js'
import { httpError } from '../validation.js'

function receiveFile(req, res, next) {
  const type = req.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if (!type) throw httpError(415, 'A file type is required.')
  res.locals.uploadType = type
  express.raw({ type: '*/*', limit: byteLimit(type), inflate: false })(req, res, next)
}

async function serveR2(media, folder, file, req, res) {
  const head = req.method === 'HEAD'
  // R2 accepts a single byte interval. Unsupported range formats get the full response.
  const range = /^bytes=(?:\d+-\d*|-\d+)$/.test(req.headers.range) ? req.headers.range : undefined
  let object
  try {
    object = await media.get(folder, file, { head, range })
  } catch (error) {
    const status = error.$metadata?.httpStatusCode
    if (status === 404) throw httpError(404, 'File not found.')
    if (status === 416) {
      const meta = await media.get(folder, file, { head: true })
      res.set('Content-Range', 'bytes */' + meta.ContentLength)
      return res.status(416).end()
    }
    throw error
  }

  if (res.destroyed) return object.Body?.destroy()
  res.set('Cache-Control', 'public, max-age=31536000, immutable')
  res.set('Accept-Ranges', 'bytes')
  if (object.ETag) res.set('ETag', object.ETag)
  if (object.LastModified) res.set('Last-Modified', object.LastModified.toUTCString())
  if (req.fresh) {
    object.Body?.destroy()
    return res.status(304).end()
  }
  if (object.ContentRange) res.status(206).set('Content-Range', object.ContentRange)
  res.set('Content-Length', String(object.ContentLength))
  if (head) return res.end()
  await pipeline(object.Body, res)
}

export function mountMedia(app, { media, requireAdmin }) {
  const extensions = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp',
    'application/pdf': 'pdf', 'video/mp4': 'mp4', 'video/webm': 'webm',
  }
  app.post('/api/upload-url', requireAdmin, express.json(), async (req, res) => {
    if (!media.direct) return res.json({ direct: false })
    const { type, size } = req.body || {}
    if (!extensions[type] || !Number.isSafeInteger(size) || size <= 0 || size > byteLimit(type)) {
      throw httpError(400, 'Invalid file type or size.')
    }
    const file = randomUUID() + '.' + extensions[type]
    const url = await media.signUpload(file, type, size)
    res.set('Cache-Control', 'no-store').json({ direct: true, url, file })
  })
  app.post('/api/upload-complete', requireAdmin, express.json(), async (req, res) => {
    const { file, type, size } = req.body || {}
    if (!media.direct || typeof file !== 'string' || mediaType('uploads', file) !== type
        || !Number.isSafeInteger(size) || size <= 0 || size > byteLimit(type)) {
      throw httpError(400, 'Invalid upload.')
    }
    try {
      await media.validateUpload(file, type, size)
    } catch {
      throw httpError(400, 'Upload validation failed.')
    }
    res.json({ url: '/uploads/' + file })
  })
  app.post('/api/upload', requireAdmin, receiveFile, async (req, res) => {
    const name = randomUUID() + '.' + uploadExtension(res.locals.uploadType, req.body)
    await media.put(name, req.body)
    res.json({ url: '/uploads/' + name })
  })

  for (const folder of ['uploads', 'images']) {
    app.get('/' + folder + '/:file', async (req, res) => {
      const { file } = req.params
      const type = mediaType(folder, file)
      if (!type) throw httpError(404, 'File not found.')
      res.set('Content-Type', type)
      res.set('Content-Security-Policy', "default-src 'none'; sandbox")
      res.set('X-Content-Type-Options', 'nosniff')
      if (type === 'application/pdf') res.attachment(file)
      if (media.roots) {
        return res.sendFile(file, { root: media.roots[folder], maxAge: '1y', immutable: true })
      }
      if (process.env.VERCEL) {
        res.set('Cache-Control', 'no-store')
        return res.redirect(302, await media.signedRead(folder, file))
      }
      await serveR2(media, folder, file, req, res)
    })
    app.use('/' + folder, () => { throw httpError(404, 'File not found.') })
  }
}
