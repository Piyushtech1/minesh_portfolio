import assert from 'node:assert/strict'
import test from 'node:test'
import seed from './seed/portfolio.json' with { type: 'json' }
import { parsePortfolio } from './validation.js'

const first = '/uploads/9562e10d-f474-41ad-b03d-3ecf5a8ac876.mp4'
const second = '/uploads/8562e10d-f474-41ad-b03d-3ecf5a8ac876.webm'

test('legacy project videos migrate and multiple videos retain their order', () => {
  const input = structuredClone(seed)
  input.projects[0].video = first
  const migrated = parsePortfolio(input)
  assert.deepEqual(migrated.projects[0].videos, [first])
  migrated.projects[0].videos = [second, first]
  const updated = parsePortfolio(migrated)
  assert.deepEqual(updated.projects[0].videos, [second, first])
  assert.equal(updated.projects[0].video, second)
  updated.projects[0].videos = []
  updated.projects[0].videoDetails = []
  const removed = parsePortfolio(updated)
  assert.deepEqual(removed.projects[0].videos, [])
  assert.equal(removed.projects[0].video, '')
})

test('project video orientation and thumbnails are saved and validated', () => {
  const input = structuredClone(seed)
  input.projects[0].videos = [first, second]
  input.projects[0].videoDetails = [
    { video: first, orientation: 'portrait', thumbnail: '/images/hero.webp' },
    { video: second, orientation: 'landscape', thumbnail: '' },
  ]
  const saved = parsePortfolio(input)
  assert.deepEqual(saved.projects[0].videoDetails, input.projects[0].videoDetails)
  input.projects[0].videoDetails[0].thumbnail = second
  assert.throws(() => parsePortfolio(input))
  input.projects[0].videoDetails[0].thumbnail = ''
  input.projects[0].videoDetails[0].orientation = 'invalid'
  assert.throws(() => parsePortfolio(input))
})

test('project video lists reject invalid media and excessive entries', () => {
  const input = structuredClone(seed)
  input.projects[0].videos = ['/images/hero.webp']
  assert.throws(() => parsePortfolio(input))
  input.projects[0].videos = Array(21).fill(first)
  assert.throws(() => parsePortfolio(input))
})
