import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function readJSON(file, defaultValue) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT' && defaultValue !== undefined) return defaultValue
    if (error instanceof SyntaxError) throw new Error('Invalid JSON in local storage.')
    throw error
  }
}

// Replace complete records atomically so a failed write keeps the previous version.
export function writeJSON(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`
  writeFileSync(temporary, JSON.stringify(value, null, 2), { mode: 0o600 })
  renameSync(temporary, file)
}

// Local development uses one process. Each read-modify-write runs without yielding
// so that concurrent requests cannot overwrite each other's changes.
export function createLocalStore({ dataDir }) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  const portfolioFile = join(dataDir, 'portfolio.json')
  const messagesFile = join(dataDir, 'messages.json')
  const adminFile = join(dataDir, 'admin.json')
  const sessions = new Map()

  function initialize(file, value) {
    try {
      writeFileSync(file, JSON.stringify(value, null, 2), { flag: 'wx', mode: 0o600 })
      return true
    } catch (error) {
      if (error.code === 'EEXIST') return false
      throw error
    }
  }

  return {
    async getPortfolio() {
      return readJSON(portfolioFile, null)
    },
    async initializePortfolio(portfolio) {
      return initialize(portfolioFile, portfolio)
    },
    async savePortfolio(portfolio, expectedRevision) {
      if (expectedRevision !== undefined) {
        const current = readJSON(portfolioFile, null)
        if (!current || (current.revision ?? 'initial') !== expectedRevision) return false
      }
      writeJSON(portfolioFile, portfolio)
      return true
    },
    async addMessage(message) {
      const messages = readJSON(messagesFile, [])
      messages.unshift(message)
      writeJSON(messagesFile, messages)
    },
    async listMessages() {
      return readJSON(messagesFile, []).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async setMessageRead(id, read) {
      const messages = readJSON(messagesFile, [])
      const message = messages.find(item => item.id === id)
      if (!message) return null
      message.read = read
      writeJSON(messagesFile, messages)
      return message
    },
    async deleteMessage(id) {
      const messages = readJSON(messagesFile, [])
      const index = messages.findIndex(item => item.id === id)
      if (index < 0) return false
      messages.splice(index, 1)
      writeJSON(messagesFile, messages)
      return true
    },
    async getAdmin() {
      return readJSON(adminFile, null)
    },
    async createAdmin(admin) {
      return initialize(adminFile, admin)
    },
    async updateAdmin(expectedVersion, admin) {
      const current = readJSON(adminFile, null)
      if (!current || current.version !== expectedVersion) return false
      writeJSON(adminFile, admin)
      return true
    },
    async createSession(session) {
      for (const [id, current] of sessions) {
        if (current.expiresAt <= Date.now()) sessions.delete(id)
      }
      sessions.set(session.id, structuredClone(session))
    },
    async getSession(id) {
      const session = sessions.get(id)
      return session?.expiresAt > Date.now() ? structuredClone(session) : null
    },
    async deleteSession(id) {
      sessions.delete(id)
    },
    async listPushSessions(version) {
      return [...sessions.values()].filter(s => s.id.startsWith('push:') && s.version === version
        && s.expiresAt > Date.now()).slice(0, 20).map(s => structuredClone(s))
    },
    async updatePushToken(id, pushToken) {
      const session = sessions.get(id)
      if (!session || !id.startsWith('push:')) return false
      session.pushToken = pushToken
      return true
    },
    async close() {
      sessions.clear()
    },
  }
}
