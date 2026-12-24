import { apiUrl } from '../api'

async function send(token, path, method = 'GET', data, keepalive = false) {
  const headers = token ? { Authorization: 'Bearer ' + token } : {}
  const options = { method, cache: 'no-store', credentials: 'omit', headers, keepalive }
  if (data !== undefined) {
    const file = data instanceof File
    headers['Content-Type'] = file ? data.type : 'application/json'
    options.body = file ? data : JSON.stringify(data)
  }

  let response
  try {
    response = await fetch(apiUrl('/api/' + path), options)
  } catch {
    throw new Error('Cannot reach the portfolio server. Check your connection and try again.')
  }
  const result = await response.json().catch(() => null)
  if (!response.ok || result === null) {
    const error = new Error(result?.error || 'Cannot reach the portfolio server. Please try again.')
    error.status = response.status
    throw error
  }
  return result
}

// Each admin view owns its own in-memory login. Refreshing, opening another tab
// or leaving the dashboard starts a new view with no way to restore the token.
export function createAdminClient() {
  let token = ''
  let generation = 0

  function revoke(value) {
    if (value) send(value, 'logout', 'POST', undefined, true).catch(() => {})
  }

  function signOut() {
    generation++
    revoke(token)
    token = ''
  }

  async function request(path, method, data) {
    const current = generation
    let result
    if (path === 'upload' && data instanceof File) {
      const ticket = await send(token, 'upload-url', 'POST', { type: data.type, size: data.size })
      if (ticket.direct) {
        let upload
        try {
          upload = await fetch(ticket.url, {
            method: 'PUT', headers: { 'Content-Type': data.type, 'If-None-Match': '*' }, body: data,
          })
        } catch {
          throw new Error('Cannot reach Cloudflare R2. Check the bucket CORS policy for this site and try again.')
        }
        if (!upload.ok) throw new Error('R2 upload failed. Check the bucket CORS settings.')
        result = await send(token, 'upload-complete', 'POST', { file: ticket.file, type: data.type, size: data.size })
      } else result = await send(token, path, method, data)
    } else result = await send(token, path, method, data)
    if (current !== generation) {
      // A login or password update may finish after the user has left the page.
      if (path === 'login' || path === 'password') revoke(result.token)
      throw new Error('Please sign in again.')
    }
    if (path === 'login' || path === 'password') {
      if (!result.token || !result.username) throw new Error('Please sign in again.')
      token = result.token
      return { username: result.username }
    }
    return result
  }

  return { request, signOut }
}
