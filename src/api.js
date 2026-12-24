// Empty by default. Set VITE_API_ORIGIN only for separate API hosting.
const origin = (import.meta.env.VITE_API_ORIGIN || '').trim().replace(/\/+$/, '')
if (origin && !/^https?:\/\/[^/?#]+$/.test(origin)) {
  throw new Error('VITE_API_ORIGIN must be an HTTP(S) origin without a path.')
}

export const apiUrl = path => origin + path
export const mediaUrl = path => path ? origin + path : ''
