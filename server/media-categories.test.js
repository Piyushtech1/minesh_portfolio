import assert from 'node:assert/strict'
import test from 'node:test'
import seed from './seed/portfolio.json' with { type: 'json' }
import { parsePortfolio } from './validation.js'

test('image and video categories persist independently for each format', () => {
  const input = structuredClone(seed)
  input.imageCategories = ['Portraits', 'Unused']
  input.videoCategories = { short: ['Reels'], long: ['Films'] }
  input.images = [{ id: 'portrait', title: 'Portrait', image: '/images/portrait.webp', category: 'portraits', description: '' }]
  const video = '/uploads/9562e10d-f474-41ad-b03d-3ecf5a8ac876.mp4'
  input.videos = ['short', 'long'].map(format => ({
    id: format, title: format, format, video, image: '/images/hero.webp',
    category: format === 'short' ? 'reels' : 'Films', description: '',
  }))
  const saved = parsePortfolio(input)
  assert.equal(saved.images[0].category, 'Portraits')
  assert.equal(saved.videos[0].category, 'Reels')
  assert.deepEqual(saved.videoCategories, { short: ['Reels'], long: ['Films'] })
  assert.deepEqual(parsePortfolio(saved), saved)

  saved.videoCategories.short = ['Clips']
  saved.videos[0].category = 'Clips'
  saved.imageCategories = ['Unused']
  saved.images[0].category = ''
  const updated = parsePortfolio(saved)
  assert.deepEqual(updated.videoCategories, { short: ['Clips'], long: ['Films'] })
  assert.equal(updated.images[0].category, '')
  assert.equal(updated.videos[1].category, 'Films')
})
