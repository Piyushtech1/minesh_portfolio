import { httpError } from './errors.js'

export function headers(clientOrigin) {
  return (req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('X-Frame-Options', 'DENY')
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    const origin = req.get('origin')
    const host = req.get('host')
    const same = origin === 'https://' + host || origin === 'http://' + host
    res.vary('Origin')
    if (origin && !same && origin !== clientOrigin) {
      throw httpError(403, 'Origin is not allowed.')
    }
    if (origin && origin === clientOrigin) {
      res.set('Access-Control-Allow-Origin', origin)
      res.set('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS')
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Range')
      res.set('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Disposition')
      res.set('Access-Control-Max-Age', '600')
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204)
    next()
  }
}

export function handleError(error, req, res, next) {
  if (res.headersSent) return next(error)
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500
  if (status >= 500) console.error('Request failed', req.method, status, error.name)
  let message = 'Unable to complete this request.'
  if (error.type === 'entity.parse.failed') message = 'Invalid JSON.'
  else if (status === 413) {
    message = res.locals.uploadType
      ? 'Choose an image or PDF up to 8 MB, or a video up to 500 MB.'
      : 'Request is too large.'
  } else if (status === 404) message = 'Not found.'
  else if (error.expose && !error.type && status < 500) message = error.message
  res.type('application/json').status(status).json({ error: message })
}
