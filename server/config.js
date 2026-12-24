import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

export function loadSettings({ local = false, preview = false } = {}) {
  const file = resolve(import.meta.dirname, '.env')
  if (existsSync(file)) process.loadEnvFile(file)
  const env = process.env
  const port = Number(env.PORT || 3001)
  const host = env.HOST || (local || preview ? '127.0.0.1' : '0.0.0.0')
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('Invalid PORT.')
  const origin = env.CLIENT_ORIGIN?.replace(/\/+$/, '') || ''
  if (origin && (URL.parse(origin)?.origin !== origin || !/^https?:\/\//.test(origin))) {
    throw new Error('CLIENT_ORIGIN must be a single HTTP(S) origin, without a path.')
  }
  const proxyHops = Number(env.TRUST_PROXY_HOPS || 0)
  if (!Number.isInteger(proxyHops) || proxyHops < 0) throw new Error('Invalid TRUST_PROXY_HOPS.')
  const common = { host, port, origin, proxyHops }
  if (local) {
    return {
      ...common, dataDir: env.DATA_DIR, initialPassword: env.ADMIN_PASSWORD,
      username: env.ADMIN_USERNAME || 'Minesh',
    }
  }
  return { ...common, ...cloudSettings(env) }
}

export function cloudSettings(env) {
  const required = ['MONGODB_URI', 'MONGODB_DB', 'R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']
  const missing = required.filter(name => !env[name]?.trim())
  if (missing.length) {
    throw new Error('Missing cloud settings: ' + missing.join(', ') + '. Use npm run dev for local preview.')
  }
  if (!/^[a-f0-9]{32}$/i.test(env.R2_ACCOUNT_ID)) throw new Error('Invalid R2_ACCOUNT_ID.')
  if (!/^mongodb(\+srv)?:\/\//.test(env.MONGODB_URI)) throw new Error('Invalid MONGODB_URI.')
  return {
    username: env.ADMIN_USERNAME || 'Minesh',
    initialPassword: env.ADMIN_PASSWORD,
    cloud: {
      mongo: { uri: env.MONGODB_URI, dbName: env.MONGODB_DB },
      r2: {
        accountId: env.R2_ACCOUNT_ID, bucket: env.R2_BUCKET,
        accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
    },
  }
}
