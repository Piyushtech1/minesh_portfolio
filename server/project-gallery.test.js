import assert from 'node:assert/strict'
import test from 'node:test'
import seed from './seed/portfolio.json' with { type: 'json' }
import { parsePortfolio } from './validation.js'

test('project gallery images persist while the cover stays separate', () => {
  const input = structuredClone(seed)
  const cover = input.projects[0].image
  input.projects[0].gallery = ['/images/hero.webp', '/images/folia.webp']
  const saved = parsePortfolio(input)
  assert.equal(saved.projects[0].image, cover)
  assert.deepEqual(saved.projects[0].gallery, input.projects[0].gallery)
  assert.deepEqual(saved.projects[1].gallery, [])
  assert.deepEqual(parsePortfolio(saved), saved)
})

test('project gallery rejects non-image paths and excessive entries', () => {
  const input = structuredClone(seed)
  input.projects[0].gallery = ['/images/../secret']
  assert.throws(() => parsePortfolio(input))
  input.projects[0].gallery = Array(31).fill('/images/hero.webp')
  assert.throws(() => parsePortfolio(input))
})
