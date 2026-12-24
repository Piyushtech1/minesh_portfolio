import assert from 'node:assert/strict'
import test from 'node:test'
import seed from './seed/portfolio.json' with { type: 'json' }
import { parsePortfolio } from './validation.js'

test('custom categories persist and are normalized across projects', () => {
  const input = structuredClone(seed)
  input.projectCategories = ['Motion Design', 'Unused category']
  input.projects[0].categories = ['motion design', 'MOTION DESIGN']
  const saved = parsePortfolio(input)
  assert.deepEqual(saved.projects[0].categories, ['Motion Design'])
  assert.ok(saved.projectCategories.includes('Unused category'))
  assert.deepEqual(parsePortfolio(saved), saved)
})

test('all categories can be removed, including the last category on a project', () => {
  const input = structuredClone(seed)
  input.projectCategories = []
  input.projects = input.projects.map(project => ({ ...project, categories: [] }))
  const saved = parsePortfolio(input)
  assert.deepEqual(saved.projectCategories, [])
  assert.ok(saved.projects.every(project => project.categories.length === 0))
})
