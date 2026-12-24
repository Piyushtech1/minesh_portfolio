import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Collection, MongoClient } from 'mongodb'
import { createMongoStore } from './mongo.js'
import { createLocalStore } from './store.js'

function local(t) {
  const dataDir = mkdtempSync(join(tmpdir(), 'minesh-store-'))
  t.after(() => rmSync(dataDir, { recursive: true, force: true }))
  return { dataDir, store: createLocalStore({ dataDir }) }
}

test('seeding is idempotent and concurrent edits cannot overwrite a newer revision', async t => {
  const { store, dataDir } = local(t)
  assert.equal(await store.getPortfolio(), null)
  assert.equal(await store.initializePortfolio({ projects: [] }), true)
  assert.equal(await store.initializePortfolio({ projects: ['unwanted'] }), false)
  assert.deepEqual(await store.getPortfolio(), { projects: [] })
  const first = { projects: ['first'], revision: 'a' }
  const second = { projects: ['second'], revision: 'b' }
  assert.equal(await store.savePortfolio(first, 'initial'), true)
  assert.equal(await store.savePortfolio(second, 'initial'), false)
  const results = await Promise.all([
    store.savePortfolio(second, 'a'),
    store.savePortfolio(first, 'a'),
  ])
  assert.deepEqual(results, [true, false])
  assert.deepEqual(await createLocalStore({ dataDir }).getPortfolio(), second)
})

test('legacy admin can be upgraded once and stale changes are rejected', async t => {
  const { store, dataDir } = local(t)
  const legacy = { salt: 'legacy', digest: 'digest' }
  writeFileSync(join(dataDir, 'admin.json'), JSON.stringify(legacy))
  const owner = { username: 'owner', version: 'one', passwordHash: 'hash' }
  assert.equal(await store.createAdmin(owner), false)
  assert.deepEqual(await store.getAdmin(), legacy)
  assert.equal(await store.updateAdmin(undefined, owner), true)
  assert.equal(await store.updateAdmin(undefined, legacy), false)
  assert.equal(await store.updateAdmin('old', legacy), false)
  assert.deepEqual(await store.getAdmin(), owner)
})

test('inbox orders by timestamp, sessions expire and logout revokes the digest', async t => {
  const { store } = local(t)
  const older = { id: '1', read: false, createdAt: '2025-03-03T18:00:00Z' }
  const newer = { id: '2', read: false, createdAt: '2025-03-03T19:00:00Z' }
  await Promise.all([store.addMessage(newer), store.addMessage(older)])
  assert.deepEqual(await store.listMessages(), [newer, older])
  assert.deepEqual(await store.setMessageRead('2', true), { ...newer, read: true })
  assert.equal(await store.deleteMessage('2'), true)
  assert.equal(await store.deleteMessage('2'), false)
  assert.equal(await store.setMessageRead('2', false), null)
  const session = { id: 'digest', version: 'one', expiresAt: new Date(Date.now() + 60000) }
  await store.createSession({ ...session, expiresAt: new Date(0) })
  assert.equal(await store.getSession(session.id), null)
  await store.createSession(session)
  assert.deepEqual(await store.getSession(session.id), session)
  await store.deleteSession(session.id)
  assert.equal(await store.getSession(session.id), null)
})

test('MongoDB uses atomic version checks, TTL cleanup and hides internal IDs', async t => {
  // Exercise driver setup and collection selection without connecting to a database.
  t.mock.method(MongoClient.prototype, 'connect', async function () { return this })
  const indexes = t.mock.method(Collection.prototype, 'createIndex', async () => {})
  const update = t.mock.method(Collection.prototype, 'updateOne', async () => ({ upsertedCount: 1 }))
  const replace = t.mock.method(Collection.prototype, 'replaceOne', async () => ({ matchedCount: 0 }))
  const find = t.mock.method(Collection.prototype, 'findOne', async () => null)
  const store = await createMongoStore({ uri: 'mongodb://127.0.0.1', dbName: 'test' })
  t.after(() => store.close())
  const ttl = indexes.mock.calls.find(call => call.this.collectionName === 'minesh_sessions')
  assert.deepEqual(ttl.arguments, [{ expiresAt: 1 }, { expireAfterSeconds: 0 }])
  const portfolio = { projects: [], revision: 'a' }
  assert.equal(await store.initializePortfolio(portfolio), true)
  assert.deepEqual(update.mock.calls[0].arguments, [
    { _id: 'published' }, { $setOnInsert: portfolio }, { upsert: true },
  ])
  assert.equal(await store.savePortfolio(portfolio, 'stale'), false)
  assert.deepEqual(replace.mock.calls[0].arguments, [
    { _id: 'published', revision: 'stale' }, portfolio, { upsert: false },
  ])
  assert.equal(await store.updateAdmin('stale', { version: 'new' }), false)
  assert.deepEqual(replace.mock.calls[1].arguments[0], { _id: 'owner', version: 'stale' })
  await store.getPortfolio()
  await store.getSession('digest')
  const [read, session] = find.mock.calls
  assert.equal(read.this.collectionName, 'minesh_portfolio')
  assert.deepEqual(read.arguments[1], { projection: { _id: 0 } })
  assert.equal(session.arguments[0]._id, 'digest')
  assert.ok(session.arguments[0].expiresAt.$gt instanceof Date)
})

test('MongoDB setup failures avoid logging credentials and close the client', async t => {
  t.mock.method(MongoClient.prototype, 'connect', async () => { throw new Error('private-info') })
  const close = t.mock.method(MongoClient.prototype, 'close', async () => {})
  await assert.rejects(createMongoStore({ uri: 'mongodb://127.0.0.1', dbName: 'test' }), error => {
    assert.match(error.message, /MongoDB startup failed/)
    assert.doesNotMatch(error.message, /private-info/)
    return true
  })
  assert.equal(close.mock.callCount(), 1)
})
