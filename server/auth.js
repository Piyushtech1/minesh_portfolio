import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { promisify } from 'node:util'
import bcrypt from 'bcrypt'
import { httpError } from './validation.js'

const legacyDerive = promisify(scrypt)
const sessionLifetime = 60 * 60 * 1000
const tokenId = token => createHash('sha256').update(token).digest('hex')

export function validateUsername(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_.-]{3,40}$/.test(value.trim())) {
    throw httpError(400, 'Use 3–40 letters, numbers, periods, underscores or hyphens for your username.')
  }
  return value.trim()
}

export function validatePassword(value) {
  if (typeof value !== 'string' || value.trim().length < 8 || Buffer.byteLength(value) > 72) {
    throw httpError(400, 'Use at least 8 characters and no more than 72 UTF-8 bytes for the password.')
  }
  return value
}

export async function credentials(username, password) {
  return {
    username: validateUsername(username),
    passwordHash: await bcrypt.hash(validatePassword(password), 12),
    version: randomUUID(),
  }
}

export async function matches(admin, password) {
  if (!admin || typeof password !== 'string' || password.length > 256) return false
  if (admin.passwordHash) {
    return Buffer.byteLength(password) <= 72 && bcrypt.compare(password, admin.passwordHash)
  }
  // The original local portfolio used scrypt. Check the old password before upgrading.
  if (!admin.salt || !admin.digest) return false
  const actual = await legacyDerive(password, admin.salt, 64)
  const expected = Buffer.from(admin.digest, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export async function initializeAdmin(store, { username, password, localPasswordFile }) {
  const existing = await store.getAdmin()
  if (existing) {
    if (!existing.passwordHash && localPasswordFile && existsSync(localPasswordFile)) {
      const original = readFileSync(localPasswordFile, 'utf8').trim()
      if (await matches(existing, original)) {
        await store.updateAdmin(existing.version, await credentials('Minesh', original))
      }
    }
    return
  }
  if (!password && !localPasswordFile) throw new Error('ADMIN_PASSWORD is required for the first cloud sign-in.')
  const initial = password || randomBytes(24).toString('base64url')
  const admin = await credentials(username, initial)
  if (!password) writeFileSync(localPasswordFile, initial + '\n', { mode: 0o600, flag: 'wx' })
  await store.createAdmin(admin)
}

export function sessionAuth(store) {
  function readToken(req) {
    return req.get('authorization')?.match(/^Bearer ([a-zA-Z0-9_-]{43})$/)?.[1]
  }

  async function current(req) {
    const token = readToken(req)
    if (!token) return null
    const session = await store.getSession(tokenId(token))
    if (!session || session.expiresAt <= new Date()) return null
    const admin = await store.getAdmin()
    return admin && admin.version === session.version ? admin : null
  }

  async function requireAdmin(req, res, next) {
    const admin = await current(req)
    if (!admin) throw httpError(401, 'Sign in to continue.')
    res.locals.admin = admin
    next()
  }

  async function revoke(req) {
    const token = readToken(req)
    if (token) await store.deleteSession(tokenId(token))
  }

  async function issue(admin) {
    const token = randomBytes(32).toString('base64url')
    const expiresAt = new Date(Date.now() + sessionLifetime)
    await store.createSession({ id: tokenId(token), version: admin.version, expiresAt })
    return { authenticated: true, username: admin.username, token, expiresAt }
  }
  return { current, requireAdmin, revoke, issue }
}

export function rateLimit(max) {
  const counts = new Map()
  const windowMs = 15 * 60 * 1000
  let nextSweep = 0
  return (req, res, next) => {
    const now = Date.now()
    if (now >= nextSweep) {
      for (const [ip, bucket] of counts) {
        if (bucket.until <= now) counts.delete(ip)
      }
      nextSweep = now + 60000
    }
    let bucket = counts.get(req.ip)
    if (!bucket || bucket.until <= now) {
      bucket = { until: now + windowMs, count: 0 }
      counts.set(req.ip, bucket)
    }
    if (++bucket.count > max) {
      res.set('Retry-After', String(Math.ceil((bucket.until - now) / 1000)))
      throw httpError(429, 'Too many attempts. Please try again later.')
    }
    next()
  }
}
