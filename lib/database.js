import { readFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

async function ensureColumn(query, table, column, definition) {
  const hasColumn = async () => (await query(`PRAGMA table_info(${table})`)).rows
    .some(field => field.name === column)
  if (await hasColumn()) return
  try {
    await query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  } catch (error) {
    // Another instance may have added the column during startup.
    if (!await hasColumn()) throw error
  }
}

async function upgradeColumns(query) {
  await ensureColumn(query, 'load_expenses', 'description', 'TEXT')
  await ensureColumn(query, 'ledger', 'final_receipt', 'INTEGER NOT NULL DEFAULT 0 CHECK(final_receipt IN (0,1))')
  await ensureColumn(query, 'ledger', 'voided', 'INTEGER NOT NULL DEFAULT 0')
  await ensureColumn(query, 'load_expenses', 'voided', 'INTEGER NOT NULL DEFAULT 0')
  await ensureColumn(query, 'load_review_presets', 'charge', 'INTEGER CHECK(charge >= 0)')
  await ensureColumn(query, 'load_review_presets', 'driver_pay', 'INTEGER CHECK(driver_pay >= 0)')
  await ensureColumn(query, 'load_reviews', 'preset_id', 'INTEGER REFERENCES load_review_presets(id)')
  await query('CREATE INDEX IF NOT EXISTS load_reviews_preset ON load_reviews(preset_id)')
}

export async function openAccountsDatabase() {
  const schema = ['001-accounts.sql', '002-load-capture.sql', '003-owner-review.sql', '004-finances.sql',
    '006-driver-pay.sql', '007-load-expenses.sql', '008-load-review-presets.sql'].map(file =>
    readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8')).join('\n')
  const remote = process.env.TURSO_DATABASE_URL
  if (!remote) {
    if (process.env.RENDER || process.env.COOKIE_SECURE === 'true') throw Error('Configure Turso for hosted persistence')
    const dir = resolve(process.env.DATA_DIR || 'data')
    mkdirSync(dir, { recursive: true })
    const db = new DatabaseSync(resolve(dir, 'loadlekka.db'))
    db.exec('PRAGMA foreign_keys=ON; BEGIN;' + schema + 'COMMIT;')
    const query = (sql, ...args) => {
      const stmt = db.prepare(sql)
      return stmt.columns().length ? { rows: stmt.all(...args) } : { rows: [], rowsAffected: stmt.run(...args).changes }
    }
    await upgradeColumns(query)
    return query
  }
  const endpoint = new URL(remote.replace(/^libsql:/, 'https:'))
  if (endpoint.protocol !== 'https:' || !process.env.TURSO_AUTH_TOKEN) throw Error('Configure HTTPS Turso URL and token')
  async function send(request) {
    const response = await fetch(new URL('/v2/pipeline', endpoint), {
      method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { Authorization: 'Bearer ' + process.env.TURSO_AUTH_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [request, { type: 'close' }] })
    })
    if (!response.ok) throw Error('Database request failed (' + response.status + ')')
    const { results } = await response.json()
    if (results[0].type !== 'ok') throw Error('Database operation failed')
    return results[0].response.result
  }
  await send({ type: 'sequence', sql: 'BEGIN;' + schema + 'COMMIT;' })
  const query = async (sql, ...params) => {
    const args = params.map(value => {
      if (value === null) return { type: 'null' }
      if (Buffer.isBuffer(value)) return { type: 'blob', base64: value.toString('base64') }
      if (typeof value === 'number' && !Number.isInteger(value)) return { type: 'float', value }
      return { type: typeof value === 'number' ? 'integer' : 'text', value: String(value) }
    })
    const result = await send({ type: 'execute', stmt: { sql, args } })
    return { rowsAffected: result.affected_row_count, rows: result.rows.map(row =>
      Object.fromEntries(row.map((cell, index) => [result.cols[index].name,
        cell.type === 'blob' ? Buffer.from(cell.base64, 'base64') : cell.type === 'integer' ? Number(cell.value) : cell.value ?? null]))) }
  }
  await upgradeColumns(query)
  return query
}
