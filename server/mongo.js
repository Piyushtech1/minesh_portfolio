import { MongoClient } from 'mongodb'

const excludeId = { projection: { _id: 0 } }

export async function createMongoStore({ uri, dbName }) {
  if (!uri || !dbName) throw new Error('Specify a MongoDB connection string and database name.')
  let client
  try {
    client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
      readPreference: 'primary',
      writeConcern: { w: 'majority' },
    })
    await client.connect()
    const db = client.db(dbName)
    const portfolio = db.collection('minesh_portfolio')
    const admins = db.collection('minesh_admin')
    const messages = db.collection('minesh_messages')
    const sessions = db.collection('minesh_sessions')
    await messages.createIndex({ createdAt: -1 })
    await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })

    // Stable primary keys keep seeding safe across restarts and parallel workers.
    async function initialize(collection, id, record) {
      const result = await collection.updateOne(
        { _id: id }, { $setOnInsert: record }, { upsert: true },
      )
      return result.upsertedCount === 1
    }

    return {
      async getPortfolio() {
        return portfolio.findOne({ _id: 'published' }, excludeId)
      },
      async initializePortfolio(content) {
        return initialize(portfolio, 'published', content)
      },
      async savePortfolio(content, expectedRevision) {
        const filter = { _id: 'published' }
        if (expectedRevision !== undefined) {
          if (typeof expectedRevision !== 'string') return false
          // Documents from before revision tracking have no revision field.
          filter.revision = expectedRevision === 'initial' ? { $in: ['initial', null] } : expectedRevision
        }
        const result = await portfolio.replaceOne(filter, content, { upsert: expectedRevision === undefined })
        return result.matchedCount === 1 || result.upsertedCount === 1
      },
      async addMessage(message) {
        await messages.insertOne({ ...message, _id: message.id })
      },
      async listMessages() {
        return messages.find({}, excludeId).sort({ createdAt: -1 }).toArray()
      },
      async setMessageRead(id, read) {
        if (typeof id !== 'string') return null
        return messages.findOneAndUpdate(
          { _id: id }, { $set: { read } },
          { ...excludeId, returnDocument: 'after', includeResultMetadata: false },
        )
      },
      async deleteMessage(id) {
        if (typeof id !== 'string') return false
        const result = await messages.deleteOne({ _id: id })
        return result.deletedCount === 1
      },
      async getAdmin() {
        return admins.findOne({ _id: 'owner' }, excludeId)
      },
      async createAdmin(admin) {
        return initialize(admins, 'owner', admin)
      },
      async updateAdmin(expectedVersion, admin) {
        if (expectedVersion !== undefined && typeof expectedVersion !== 'string') return false
        const version = expectedVersion === undefined ? { $exists: false } : expectedVersion
        const result = await admins.replaceOne({ _id: 'owner', version }, admin)
        return result.matchedCount === 1
      },
      async createSession(session) {
        await sessions.insertOne({ ...session, _id: session.id })
      },
      async getSession(id) {
        if (typeof id !== 'string') return null
        // Expiration is checked on every lookup, independent of the TTL monitor.
        return sessions.findOne({ _id: id, expiresAt: { $gt: new Date() } }, excludeId)
      },
      async deleteSession(id) {
        if (typeof id === 'string') await sessions.deleteOne({ _id: id })
      },
      async listPushSessions(version) {
        return sessions.find({ _id: /^push:/, version, expiresAt: { $gt: new Date() } }, excludeId).limit(20).toArray()
      },
      async updatePushToken(id, pushToken) {
        if (typeof id !== 'string' || !id.startsWith('push:')) return false
        const result = await sessions.updateOne({ _id: id }, { $set: { pushToken } })
        return result.matchedCount === 1
      },
      async close() {
        await client.close()
      },
    }
  } catch {
    await client?.close().catch(() => {})
    // Parser and connection errors can contain secrets from the URI.
    throw new Error('MongoDB startup failed. Check the URI, database permissions and Atlas network access.')
  }
}
