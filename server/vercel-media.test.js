import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import mediaHandler from '../api/media.js'

test('bundled artwork is available as static Vercel assets', async () => {
  const seed = new URL('./seed/images/', import.meta.url)
  const published = new URL('../public/images/', import.meta.url)
  for (const file of await readdir(seed)) {
    assert.deepEqual(await readFile(new URL(file, published)), await readFile(new URL(file, seed)))
  }
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'))
  assert.ok(config.rewrites.some(rule => rule.source === '/uploads/:file' && rule.destination === '/api/media?file=:file'))
  assert.ok(!config.rewrites.some(rule => rule.source === '/images/:file'))
})

test('Vercel media endpoint rejects invalid paths and methods', async () => {
  async function request(method, file) {
    const response = {
      headers: {},
      setHeader(name, value) { this.headers[name] = value },
      status(code) { this.code = code; return this },
      end() { return this },
    }
    await mediaHandler({ method, query: { file } }, response)
    return response
  }
  assert.equal((await request('GET', '../secret')).code, 404)
  assert.equal((await request('GET', ['file.webp'])).code, 404)
  assert.equal((await request('POST', 'file.webp')).code, 405)
})
