import { randomUUID } from 'node:crypto'
import { httpError, parsePortfolio } from '../validation.js'
import { mediaType } from '../media.js'
import seed from '../seed/portfolio.json' with { type: 'json' }

export async function initializePortfolio(store) {
  await store.initializePortfolio({ ...parsePortfolio(seed), revision: 'initial' })
}

function uploadsIn(content, found = new Set()) {
  if (typeof content === 'string') {
    const match = content.match(/^\/uploads\/([^/]+)$/)
    if (match && mediaType('uploads', match[1])) found.add(match[1])
  } else if (content && typeof content === 'object') {
    Object.values(content).forEach(value => uploadsIn(value, found))
  }
  return found
}

export function mountPortfolio(api, { store, requireAdmin, media }) {
  api.get('/portfolio', async (req, res) => {
    const saved = await store.getPortfolio()
    if (!saved) throw httpError(503, 'Portfolio is unavailable.')
    // Older local portfolios did not have editable page headings or video fields.
    const content = parsePortfolio({ ...saved, pages: saved.pages || seed.pages })
    res.json({ ...content, revision: saved.revision ?? 'initial' })
  })
  api.put('/portfolio', requireAdmin, async (req, res) => {
    const portfolio = { ...parsePortfolio(req.body), revision: randomUUID() }
    const previous = await store.getPortfolio()
    const revision = req.body.revision
    if (typeof revision !== 'string' || !await store.savePortfolio(portfolio, revision)) {
      throw httpError(409, 'This portfolio was changed elsewhere. Copy your edits and sign in again to load the latest version.')
    }
    // Remove only uploaded files no longer referenced by any published section.
    const used = uploadsIn(portfolio)
    for (const file of uploadsIn(previous)) {
      if (!used.has(file)) {
        try { await media.remove(file) } catch { console.error('Unable to remove unused upload.') }
      }
    }
    res.json(portfolio)
  })
}
