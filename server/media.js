import { mkdirSync } from 'node:fs'
import { readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import {
  DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, paginateListObjectsV2, PutObjectCommand, S3Client,
} from '@aws-sdk/client-s3'
import { httpError } from './errors.js'

const formats = {
  jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm',
}
const uploadName = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpg|png|gif|webp|pdf|mp4|webm)$/
const imageName = /^[a-z0-9][a-z0-9_-]*\.(?:jpg|png|gif|webp)$/

export function mediaType(folder, file) {
  if (!(folder === 'images' ? imageName : uploadName).test(file)) return null
  return formats[extname(file).slice(1)]
}

export function byteLimit(type) {
  if (!Object.values(formats).includes(type)) throw httpError(415, 'Unsupported file type.')
  return (type.startsWith('video/') ? 500 : 8) * 1024 * 1024
}

export function uploadExtension(type, data) {
  if (!Buffer.isBuffer(data) || !data.length) throw httpError(400, 'No file received.')
  if (data.length > byteLimit(type)) throw httpError(413, 'File too large.')
  const starts = hex => data.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'))
  const text = (from, to) => data.toString('latin1', from, to)
  if (type === 'application/pdf' && text(0, 5) === '%PDF-') return 'pdf'
  if (type === 'image/png' && starts('89504e470d0a1a0a')) return 'png'
  if (type === 'image/jpeg' && starts('ffd8ff')) return 'jpg'
  if (type === 'image/gif' && /^GIF8[79]a$/.test(text(0, 6))) return 'gif'
  if (type === 'image/webp' && text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp'
  if (type === 'video/mp4' && text(4, 8) === 'ftyp' &&
      /^(isom|iso[2-9]|mp4[12]|avc1|dash|M4V |MSNV|cmfc|cmfs)$/.test(text(8, 12))) return 'mp4'
  if (type === 'video/webm' && starts('1a45dfa3') && text(4, 256).includes('webm')) return 'webm'
  throw httpError(415, 'Choose a matching JPEG, PNG, WebP, GIF, MP4, WebM or PDF file.')
}

export function createLocalMedia({ dataDir, imagesDir }) {
  const roots = { uploads: resolve(dataDir, 'uploads'), images: resolve(imagesDir) }
  mkdirSync(roots.uploads, { recursive: true, mode: 0o700 })
  return {
    roots,
    put: (file, data) => writeFile(join(roots.uploads, file), data, { flag: 'wx' }),
    remove: file => unlink(join(roots.uploads, file)).catch(error => {
      if (error.code !== 'ENOENT') throw error
    }),
    close() {},
  }
}

export function createR2Media({ accountId, bucket, accessKeyId, secretAccessKey, endpoint }) {
  const client = new S3Client({
    region: 'auto',
    endpoint: endpoint || 'https://' + accountId + '.r2.cloudflarestorage.com',
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  })
  const object = (folder, file) => ({ Bucket: bucket, Key: 'minesh/' + folder + '/' + file })
  const write = (folder, file, data) => client.send(new PutObjectCommand({
    ...object(folder, file), Body: data, ContentType: mediaType(folder, file), IfNoneMatch: '*',
  }))

  // One list request on a normal restart. Concurrent server starts cannot overwrite a key.
  async function seedFolder(folder, directory) {
    const entries = await readdir(directory, { withFileTypes: true }).catch(error => {
      if (folder === 'uploads' && error.code === 'ENOENT') return []
      throw error
    })
    const files = entries.filter(entry => entry.isFile() && mediaType(folder, entry.name))
    if (!files.length) return
    const prefix = object(folder, '').Key
    const pending = new Set(files.map(file => file.name))
    for await (const page of paginateListObjectsV2({ client }, { Bucket: bucket, Prefix: prefix })) {
      for (const { Key } of page.Contents ?? []) pending.delete(Key.slice(prefix.length))
      if (!pending.size) return
    }
    for (const name of pending) {
      const file = join(directory, name)
      const type = mediaType(folder, name)
      if ((await stat(file)).size > byteLimit(type)) throw new Error('Oversized media file: ' + name)
      const data = await readFile(file)
      uploadExtension(type, data)
      try {
        await write(folder, name, data)
      } catch (error) {
        if (error.$metadata?.httpStatusCode !== 412) throw error
      }
    }
  }

  return {
    direct: true,
    async signUpload(file, type, size) {
      return getSignedUrl(client, new PutObjectCommand({
        ...object('uploads', file), ContentType: type, ContentLength: size, IfNoneMatch: '*',
      }), { expiresIn: 300 })
    },
    async validateUpload(file, type, size) {
      const meta = await client.send(new HeadObjectCommand(object('uploads', file)))
      if (meta.ContentLength !== size || meta.ContentType !== type) throw httpError(400, 'Upload size or type mismatch.')
      const result = await client.send(new GetObjectCommand({ ...object('uploads', file), Range: 'bytes=0-255' }))
      const prefix = Buffer.from(await result.Body.transformToByteArray())
      if (uploadExtension(type, prefix) !== extname(file).slice(1)) throw httpError(400, 'Invalid upload.')
    },
    async signedRead(folder, file, { head = false } = {}) {
      const command = head ? new HeadObjectCommand(object(folder, file)) : new GetObjectCommand(object(folder, file))
      return getSignedUrl(client, command, { expiresIn: 3600 })
    },
    async seed({ imagesDir, dataDir, includeUploads = false }) {
      await seedFolder('images', imagesDir)
      if (includeUploads) await seedFolder('uploads', join(dataDir, 'uploads'))
    },
    put: (file, data) => write('uploads', file, data),
    remove: file => client.send(new DeleteObjectCommand(object('uploads', file))),
    get(folder, file, { head, range }) {
      const key = object(folder, file)
      return client.send(head
        ? new HeadObjectCommand(key)
        : new GetObjectCommand({ ...key, Range: range }))
    },
    close: () => client.destroy(),
  }
}
