import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { createAccountsHandler } from '../lib/accounts.js'

test('sessions and driver assignment boundaries survive reopening the database', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'loadlekka-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const password = randomUUID()
  Object.assign(process.env, { DATA_DIR: dir, OWNER_USERNAME: 'owner', OWNER_PASSWORD: password,
    TURSO_DATABASE_URL: '', RENDER: '', COOKIE_SECURE: 'false' })
  let handler = await createAccountsHandler()
  async function call(path, data, cookie) {
    const req = Readable.from(data ? [Buffer.from(JSON.stringify(data))] : [])
    Object.assign(req, { url: '/api/' + path, method: data ? 'POST' : 'GET',
      socket: { remoteAddress: 'localhost' }, headers: { 'content-type': 'application/json', cookie } })
    const result = {}
    await handler(req, { setHeader(k, v) { if (k === 'Set-Cookie') result.cookie = v.split(';')[0] },
      writeHead(status) { result.status = status }, end(body) { result.data = JSON.parse(body) } })
    return result
  }
  assert.equal((await call('me')).status, 401)
  assert.equal((await call('login', { username: 'owner', password: 'wrong' })).status, 401)
  const owner = (await call('login', { username: 'owner', password })).cookie
  const setup = data => call('owner/setup', data, owner)
  for (const username of ['one','two']) await setup({ action: 'driver', name: username, username, password })
  await setup({ action: 'tractor', name: 'KA-01' })
  const { drivers, tractors } = (await setup()).data
  const link = { driver: drivers[0].id, tractor: tractors[0].id }
  await setup({ action: 'assign', ...link })
  handler = await createAccountsHandler()
  const one = (await call('login', { username: 'one', password })).cookie
  const two = (await call('login', { username: 'two', password })).cookie
  assert.deepEqual((await call('driver', null, one)).data.tractors, tractors)
  assert.deepEqual((await call('driver', null, two)).data.tractors, [])
  assert.equal((await call('owner/setup', { action: 'assign', ...link }, two)).status, 403)
  await setup({ action: 'unassign', ...link })
  assert.deepEqual((await call('driver', null, one)).data.tractors, [])
  await call('logout', {}, one)
  assert.equal((await call('me', null, one)).status, 401)
})
