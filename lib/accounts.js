import { driverPay, finance, presetCustomerPayments } from './finance.js'
import { handleLoads } from './loads.js'
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { openAccountsDatabase } from './database.js'

function password(value, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(value, salt, 64).toString('hex')
}
const hash = token => createHash('sha256').update(token).digest('hex')
const fail = (status, message) => { throw Object.assign(new Error(message), { status }) }
const requireValue = (value, message) => { if (!value) fail(400, message); return value }
const clean = (value, max = 200) => typeof value === 'string' ? value.trim().slice(0, max) || null : null
function presetAmount(value) {
  if (value == null || value === '') return null
  requireValue(typeof value === 'string' && /^\d{1,9}(\.\d{1,2})?$/.test(value), 'Enter a rupee amount with up to two decimal places')
  return Math.round(Number(value) * 100)
}
const id = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null
const cookie = (value, age, secure) => 'session=' + value + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + age + secure
function json(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(value))
}
async function body(req, limit = 32768) {
  const parts = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > limit) fail(413, 'Upload is too large')
    parts.push(part)
  }
  return Buffer.concat(parts)
}
async function jsonBody(req) {
  requireValue(req.headers['content-type']?.startsWith('application/json'), 'Expected JSON')
  const data = await body(req)
  try { return JSON.parse(data) } catch { fail(400, 'Invalid JSON') }
}

export async function createAccountsHandler() {
  const query = await openAccountsDatabase()
  const rows = async (...args) => (await query(...args)).rows
  const first = async (...args) => (await rows(...args))[0]
  const secure = process.env.RENDER || process.env.COOKIE_SECURE === 'true' ? '; Secure' : ''
  const sessions = new Map()
if (!await first("SELECT id FROM users WHERE role='owner'")) {
  const username = process.env.OWNER_USERNAME?.trim().toLowerCase()
  const secret = process.env.OWNER_PASSWORD
  if (!username || !secret || secret.length > 256 || secret.length < 12 || secret === 'replace-with-a-unique-long-password') {
    throw new Error('Set OWNER_USERNAME and a unique OWNER_PASSWORD of at least 12 characters in .env')
  }
  await query("INSERT INTO users(username,name,password,role) VALUES (?,?,?,'owner')", username, 'Owner', password(secret))
}

  return async function accounts(req, res) {
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    const method = req.method
    if (method !== 'GET' && (req.headers['sec-fetch-site'] === 'cross-site' ||
      (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host))) fail(403, 'Invalid request origin')
    if (method === 'POST' && path === '/api/login') {
      const key = req.socket.remoteAddress
      const now = Date.now()
      for (const [address, item] of sessions) if (item.expires <= now) sessions.delete(address)
      const attempt = sessions.get(key) || { count: 0, expires: now + 600000 }
      if (attempt.count >= 30) fail(429, 'Too many attempts. Try again in 10 minutes.')

      const data = await jsonBody(req)
      const username = clean(data.username, 80)?.toLowerCase() || ''
      const secret = typeof data.password === 'string' ? data.password.slice(0, 256) : ''
      const user = await first('SELECT * FROM users WHERE username=?', username)
      const stored = user?.password || '00000000000000000000000000000000:' + '0'.repeat(128)
      if (!timingSafeEqual(Buffer.from(password(secret, stored.split(':')[0])), Buffer.from(stored)) || !user) {
        attempt.count++
        sessions.set(key, attempt)
        fail(401, 'Invalid username or password / ಬಳಕೆದಾರ ಹೆಸರು ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ತಪ್ಪಾಗಿದೆ')
      }
      await query('DELETE FROM sessions WHERE expires<=?', now)
      const token = randomBytes(32).toString('hex')
      await query('INSERT INTO sessions VALUES (?,?,?)', hash(token), user.id, now + 604800000)
      res.setHeader('Set-Cookie', cookie(token, 604800, secure))
      return json(res, { role: user.role })
    }
    const token = req.headers.cookie?.match(/(?:^|; )session=([a-f0-9]{64})(?:;|$)/)?.[1]
    const user = token && await first(
      'SELECT u.id,u.role,u.name FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?',
      hash(token), Date.now())
    if (!user) fail(401, 'Sign in / ಲಾಗಿನ್ ಮಾಡಿ')
    if (method === 'POST' && path === '/api/logout') {
      await query('DELETE FROM sessions WHERE token=?', hash(token))
      res.setHeader('Set-Cookie', cookie('', 0, secure))
      return json(res, { ok: true })
    }
    if (path === '/api/loads' || path.startsWith('/api/loads/')) return await handleLoads({ path, method, req, res, user, query, first, rows, body, json, fail })
    if (method === 'GET' && path === '/api/me') return json(res, user)

    if (method === 'GET' && path === '/api/driver/pay') {
      if (user.role !== 'driver') fail(403, 'Driver access required')
      const pay = await driverPay(first, user.id)
      return json(res, { ...pay, presetPayments: await presetCustomerPayments(rows, user.id) })
    }
    if (method === 'GET' && path === '/api/driver') {
      if (user.role !== 'driver') fail(403, 'Driver access required')
      return json(res, { tractors: await rows('SELECT t.* FROM tractors t JOIN assignments a ON t.id=a.tractor_id WHERE a.driver_id=? ORDER BY t.name', user.id) })
    }
    if (!path.startsWith('/api/owner')) fail(404, 'Page not found')
    if (user.role !== 'owner') fail(403, 'Owner access required')

    if (method === 'GET' && path === '/api/owner/preset-payments') {
      return json(res, await presetCustomerPayments(rows))
    }
    if (path === '/api/owner/finance') {
      const result = await finance({ method, url: new URL(req.url, 'http://localhost'), data: method === 'POST' ? await jsonBody(req) : {}, query, first, rows, requireValue, fail })
      return json(res, result)
    }
    if (path === '/api/owner/setup') {
      if (method === 'GET') return json(res, {
        tractors: await rows('SELECT * FROM tractors ORDER BY name'),
        drivers: await rows("SELECT id,name,username FROM users WHERE role='driver' ORDER BY name"),
        reviewPresets: await rows('SELECT id,name,customer,material,charge,driver_pay FROM load_review_presets ORDER BY name'),
        assignments: await rows(`SELECT a.*,u.name driver,t.name tractor FROM assignments a
          JOIN users u ON u.id=a.driver_id JOIN tractors t ON t.id=a.tractor_id ORDER BY driver,tractor`)
      })
      if (method === 'POST') {
        const data = await jsonBody(req)
        const name = clean(data.name, 80)
        if (data.action === 'review_preset') {
          if (data.preset_id) {
            const presetId = id(data.preset_id)
            const updated = await query('UPDATE load_review_presets SET charge=?,driver_pay=? WHERE id=?',
              presetAmount(data.charge), presetAmount(data.driver_pay), presetId)
            if (!updated.rowsAffected) fail(404, 'Preset unavailable')
            return json(res, { ok: true })
          }
          const customer = requireValue(clean(data.customer), 'Enter a customer name')
          const material = requireValue(clean(data.material), 'Choose a material')
          const saved = await query(`INSERT INTO load_review_presets(name,customer,material,charge,driver_pay) VALUES (?,?,?,?,?)
            ON CONFLICT(name) DO NOTHING`,
            requireValue(name, 'Enter a preset name'), customer, material, presetAmount(data.charge), presetAmount(data.driver_pay))
          if (!saved.rowsAffected) fail(409, 'A preset with that name already exists')
        } else if (data.action === 'tractor') {
          await query(`INSERT INTO tractors(name) VALUES (?) ON CONFLICT(name) DO NOTHING`, requireValue(name, 'Enter a tractor name'))
        } else if (data.action === 'rename') {
          const duplicate = await first('SELECT id FROM tractors WHERE name=? AND id<>?', name, id(data.tractor))
          if (duplicate) fail(409, 'Tractor name already exists')
          await query('UPDATE tractors SET name=? WHERE id=?', requireValue(name, 'Enter a name'), id(data.tractor))
        } else if (data.action === 'driver') {
          const username = clean(data.username, 80)?.toLowerCase()
          requireValue(username && /^[a-z0-9_.-]+$/.test(username), 'Enter a valid username')
          requireValue(typeof data.password === 'string' && data.password.length >= 12 && data.password.length <= 256, 'Password must be 12–256 characters')
          const created = await query("INSERT INTO users(username,name,password,role) VALUES (?,?,?,'driver') ON CONFLICT(username) DO NOTHING",
            username, requireValue(name, 'Enter driver name'), password(data.password))
          if (!created.rowsAffected) fail(409, 'Username already exists')
        } else if (data.action === 'assign' || data.action === 'unassign') {
          const driver = id(data.driver)
          const tractor = id(data.tractor)
          requireValue(await first("SELECT id FROM users WHERE id=? AND role='driver'", driver), 'Choose a driver')
          requireValue(await first('SELECT id FROM tractors WHERE id=?', tractor), 'Choose a tractor')
          if (data.action === 'assign') await query('INSERT INTO assignments VALUES (?,?) ON CONFLICT DO NOTHING', driver, tractor)
          else await query('DELETE FROM assignments WHERE driver_id=? AND tractor_id=?', driver, tractor)
        } else fail(400, 'Invalid setup action')
        return json(res, { ok: true })
      }
    }
    fail(404, 'Page not found')
  } catch (error) {
    if (!error.status) console.error(error)
    if (!res.headersSent) json(res, { error: error.status ? error.message : 'Could not save or retrieve data. Try again.' }, error.status || 500)
    else res.end()
  }
  }
}
