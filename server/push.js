import { createSign } from 'node:crypto'

export function pushConfigured(env = process.env) {
  return Boolean(env.FIREBASE_SERVICE_ACCOUNT?.trim())
}

export function serviceAccount(env = process.env) {
  try {
    const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT)
    if (!/^[a-z0-9-]+$/.test(account.project_id) || !account.client_email?.includes('@')
        || !account.private_key?.includes('BEGIN PRIVATE KEY')) throw new Error()
    return account
  } catch {
    throw new Error('Invalid Firebase service account configuration.')
  }
}

let cached
async function accessToken(account, fetcher) {
  if (cached?.email === account.client_email && cached.until > Date.now() + 60000) return cached.token
  const now = Math.floor(Date.now() / 1000)
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const input = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })
  const signature = createSign('RSA-SHA256').update(input).sign(account.private_key, 'base64url')
  const response = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(4000),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: input + '.' + signature }),
  })
  if (!response.ok) throw new Error('Firebase authorization failed.')
  const result = await response.json()
  if (!result.access_token) throw new Error('Firebase authorization failed.')
  cached = { email: account.client_email, token: result.access_token, until: Date.now() + Number(result.expires_in || 3600) * 1000 }
  return cached.token
}

export async function sendInboxPush(store, version, { env = process.env, fetcher = fetch } = {}) {
  if (!pushConfigured(env)) return
  const devices = await store.listPushSessions(version)
  if (!devices.length) return
  const account = serviceAccount(env)
  const bearer = await accessToken(account, fetcher)
  await Promise.all(devices.map(async device => {
    try {
      const response = await fetcher('https://fcm.googleapis.com/v1/projects/' + account.project_id + '/messages:send', {
        method: 'POST', signal: AbortSignal.timeout(5000),
        headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: {
          token: device.pushToken,
          notification: { title: 'New portfolio enquiry', body: 'Someone sent a message through your contact form.' },
          data: { open_inbox: 'true' },
          android: { priority: 'high', notification: { channel_id: 'inbox', icon: 'inbox_notification' } },
        } }),
      })
      if (response.status === 404) {
        const error = await response.json().catch(() => ({}))
        if (error.error?.details?.some(detail => detail.errorCode === 'UNREGISTERED')) await store.deleteSession(device.id)
      }
      if (!response.ok) console.error('Firebase inbox delivery failed:', response.status)
    } catch { console.error('Firebase inbox delivery failed.') }
  }))
}
