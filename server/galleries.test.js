import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from './index.js'

test('gallery images and short and long videos support authenticated CRUD', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'minesh-gallery-'))
  const app = await createApp({ dataDir, initialPassword: 'temporary-test-password' })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    await app.locals.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  let token = ''
  async function request(path, method = 'GET', data) {
    const response = await fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    const result = await response.json()
    assert.equal(response.ok, true, result.error)
    return result
  }
  token = (await request('login', 'POST', { username: 'Minesh', password: 'temporary-test-password' })).token
  let portfolio = await request('portfolio')
  portfolio.images.push({ id: 'test-image', title: 'Image', image: '/images/soda.webp', description: '' })
  portfolio.videos.push(...['short', 'long'].map(format => ({
    id: format, title: format, format, image: '/images/soda.webp',
    video: '/uploads/9562e10d-f474-41ad-b03d-3ecf5a8ac876.mp4', description: '',
  })))
  portfolio = await request('portfolio', 'PUT', portfolio)
  assert.equal((await request('portfolio')).videos.length, 2)
  portfolio.videos[0].title = 'Updated'
  portfolio.images[0].description = 'Updated image'
  portfolio = await request('portfolio', 'PUT', portfolio)
  assert.equal(portfolio.videos[0].title, 'Updated')
  portfolio.images = []
  portfolio.videos = []
  await request('portfolio', 'PUT', portfolio)
  assert.deepEqual((await request('portfolio')).videos, [])
})
