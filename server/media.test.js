import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import express from 'express'
import { createLocalMedia, createR2Media, byteLimit, uploadExtension } from './media.js'
import { mountMedia } from './routes/media.js'

const imagesDir = join(import.meta.dirname, 'seed', 'images')
const mp4 = Buffer.from('000000186674797069736f6d0000020069736f6d6d703431', 'hex')
const webm = Buffer.from('1a45dfa3874282847765626d', 'hex')

async function listen(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port
}

async function temporaryData(t) {
  const directory = await mkdtemp(join(tmpdir(), 'minesh-media-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}

async function exerciseRoutes(t, media) {
  const app = express()
  mountMedia(app, {
    media,
    requireAdmin(req, res, next) {
      if (req.headers.authorization === 'Bearer test') return next()
      res.sendStatus(401)
    },
  })
  app.use((error, req, res, next) => res.sendStatus(error.status || 500))
  const origin = await listen(t, app)
  assert.equal((await fetch(origin + '/api/upload', { method: 'POST' })).status, 401)
  assert.equal((await fetch(origin + '/images/hero.webp')).headers.get('content-type'), 'image/webp')
  for (const path of ['/uploads/nested/x', '/uploads/x.mp4', '/images/secret.txt', '/images/missing.png']) {
    assert.equal((await fetch(origin + path)).status, 404)
  }
  const headers = { Authorization: 'Bearer test', 'Content-Type': 'video/mp4' }
  const upload = body => fetch(origin + '/api/upload', { method: 'POST', headers, body })
  assert.equal((await upload(webm)).status, 415)
  const { url } = await (await upload(mp4)).json()
  assert.match(url, /^\/uploads\/[a-f0-9-]{36}\.mp4$/)
  const full = await fetch(origin + url)
  assert.equal(full.headers.get('content-type'), 'video/mp4')
  assert.match(full.headers.get('cache-control'), /immutable/)
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), mp4)
  const head = await fetch(origin + url, { method: 'HEAD' })
  assert.equal(head.headers.get('content-length'), String(mp4.length))
  assert.equal(head.headers.get('accept-ranges'), 'bytes')
  const part = await fetch(origin + url, { headers: { Range: 'bytes=4-7' } })
  assert.equal(part.status, 206)
  assert.equal(part.headers.get('content-range'), 'bytes 4-7/24')
  assert.equal(await part.text(), 'ftyp')
  const invalid = await fetch(origin + url, { headers: { Range: 'bytes=999-1000' } })
  assert.equal(invalid.status, 416)
}

test('media signatures and file size limits', () => {
  assert.equal(uploadExtension('video/webm', webm), 'webm')
  assert.equal(uploadExtension('video/mp4', mp4), 'mp4')
  assert.equal(byteLimit('image/jpeg'), 8 * 1024 * 1024)
  assert.equal(byteLimit('video/webm'), 500 * 1024 * 1024)
  assert.equal(byteLimit('video/mp4'), 500 * 1024 * 1024)
  assert.throws(() => uploadExtension('image/jpeg', Buffer.alloc(8 * 1024 * 1024 + 1)), { status: 413 })
  assert.throws(() => uploadExtension('video/webm', mp4), { status: 415 })
  assert.throws(() => uploadExtension('image/svg+xml', Buffer.from('<svg/>')), { status: 415 })
  assert.throws(() => uploadExtension('image/png', Buffer.from('<html/>')), { status: 415 })
})

test('development media routes enforce access and support video seeking', async t => {
  const dataDir = await temporaryData(t)
  await exerciseRoutes(t, createLocalMedia({ imagesDir, dataDir }))
})

// Exercise actual S3 SDK request/response handling without external accounts or networking.
test('private R2 storage seeds once, imports known uploads and streams ranges', async t => {
  const objects = new Map()
  let writes = 0
  const endpoint = await listen(t, async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    if (!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256')) return res.writeHead(403).end()
    if (url.searchParams.has('list-type')) {
      const items = [...objects.keys()].filter(key => key.startsWith(url.searchParams.get('prefix')))
      const contents = items.map(key => '<Contents><Key>' + key + '</Key></Contents>').join('')
      return res.end('<ListBucketResult>' + contents + '</ListBucketResult>')
    }
    const key = url.pathname.slice('/test-bucket/'.length)
    if (req.method === 'PUT') {
      if (req.headers['if-none-match'] !== '*') return res.writeHead(400).end()
      writes++
      const parts = []
      for await (const chunk of req) parts.push(chunk)
      objects.set(key, Buffer.concat(parts))
      return res.end()
    }
    const data = objects.get(key)
    if (!data) return res.writeHead(404).end()
    if (req.headers.range) {
      if (req.headers.range !== 'bytes=4-7') return res.writeHead(416).end()
      return res.writeHead(206, { 'Content-Length': 4, 'Content-Range': 'bytes 4-7/24' })
        .end(data.subarray(4, 8))
    }
    res.writeHead(200, { 'Content-Length': data.length }).end(data)
  })
  const media = createR2Media({
    bucket: 'test-bucket', accessKeyId: 'test', secretAccessKey: 'test', endpoint,
  })
  t.after(() => media.close())
  const dataDir = await temporaryData(t)
  const uploads = join(dataDir, 'uploads')
  const legacyName = '9562e10d-f474-41ad-b03d-3ecf5a8ac876.webm'
  await mkdir(uploads)
  await writeFile(join(uploads, legacyName), webm)
  await writeFile(join(uploads, 'unrelated.txt'), 'unrelated')
  await media.seed({ imagesDir, dataDir })
  assert.equal(writes, 9)
  await media.seed({ imagesDir, dataDir, includeUploads: true })
  assert.equal(writes, 10)
  assert.deepEqual(objects.get('minesh/uploads/' + legacyName), webm)
  await exerciseRoutes(t, media)
  assert.equal(writes, 11)
})
