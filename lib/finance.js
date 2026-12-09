function validDay(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false
  const parsed = new Date(value + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

export async function finance({ method, url, data, query, first, rows, requireValue, fail }) {
  if (method === 'GET') {
    const from = url.searchParams.get('from') || '0001-01-01'
    const to = url.searchParams.get('to') || '9999-12-31'
    const tractor = url.searchParams.get('tractor') || null
    requireValue(validDay(from) && validDay(to) && from <= to, 'Check the date range')
    const args = [tractor, tractor, from, to]
    const loads = await rows(`SELECT l.id,l.load_day,t.name tractor,r.customer,c.amount charge,
      COALESCE((SELECT SUM(amount) FROM ledger WHERE load_id=l.id AND kind='receipt'),0) received
      FROM loads l JOIN tractors t ON t.id=l.tractor_id LEFT JOIN load_reviews r ON r.load_id=l.id
      LEFT JOIN charges c ON c.load_id=l.id WHERE (? IS NULL OR l.tractor_id=?) AND l.load_day BETWEEN ? AND ?
      ORDER BY l.load_day DESC,l.id DESC`, ...args)
    const entries = await rows(`SELECT x.*,t.name tractor,u.name driver FROM ledger x JOIN tractors t ON t.id=x.tractor_id
      LEFT JOIN users u ON u.id=x.driver_id WHERE (? IS NULL OR x.tractor_id=?) AND day BETWEEN ? AND ?
      ORDER BY day DESC,x.rowid DESC`, ...args)
    const totals = { charge: 0, outstanding: 0, overpayment: 0, receipt: 0, payout: 0, fuel: 0 }
    for (const load of loads) {
      load.outstanding = load.charge === null ? null : Math.max(0, load.charge - load.received)
      load.overpayment = load.charge === null ? 0 : Math.max(0, load.received - load.charge)
      totals.charge += load.charge || 0
      totals.outstanding += load.outstanding || 0
      totals.overpayment += load.overpayment
    }
    for (const entry of entries) totals[entry.kind] += entry.amount
    const history = await rows(`SELECT x.*,t.name tractor,u.name driver FROM ledger x JOIN loads l ON l.id=x.load_id
      JOIN tractors t ON t.id=x.tractor_id LEFT JOIN users u ON u.id=x.driver_id
      WHERE (? IS NULL OR l.tractor_id=?) AND l.load_day BETWEEN ? AND ? ORDER BY x.day DESC,x.rowid DESC`, ...args)
    return { loads, entries, totals, history }
  }
  if (method !== 'POST') fail(405, 'Unsupported method')
  const { kind } = data
  requireValue(['charge','receipt','payout','fuel'].includes(kind), 'Choose an entry type')
  requireValue(/^\d{1,9}(\.\d{1,2})?$/.test(String(data.amount)), 'Enter a rupee amount with up to two decimal places')
  const amount = Math.round(Number(data.amount) * 100)
  requireValue(amount > 0 || kind === 'charge', 'Amount must be positive')
  const load = data.load ? await first('SELECT id,tractor_id,driver_id FROM loads WHERE id=?', data.load) : null
  requireValue(kind === 'fuel' ? !data.load : load, 'Choose a valid load for charges, receipts and payouts. Record fuel separately.')
  if (kind === 'charge') {
    await query('INSERT INTO charges VALUES (?,?) ON CONFLICT(load_id) DO UPDATE SET amount=excluded.amount', load.id, amount)
    return { ok: true }
  }
  const tractor = load?.tractor_id ?? Number(data.tractor)
  const driver = kind === 'payout' ? load?.driver_id ?? Number(data.driver) : null
  requireValue(Number.isSafeInteger(tractor) && await first('SELECT id FROM tractors WHERE id=?', tractor), 'Choose a tractor')
  if (kind === 'payout') requireValue(Number.isSafeInteger(driver) && await first("SELECT id FROM users WHERE id=? AND role='driver'", driver), 'Choose a driver')
  requireValue(validDay(data.day), 'Choose a valid transaction date')
  requireValue(typeof data.request_id === 'string' && /^[a-z0-9-]{16,64}$/i.test(data.request_id), 'Invalid request ID')
  const values = [kind, load?.id ?? null, tractor, driver, amount, data.day]
  const saved = await query('INSERT INTO ledger VALUES (?,?,?,?,?,?,?) ON CONFLICT(request_id) DO NOTHING', data.request_id, ...values)
  if (!saved.rowsAffected) {
    const previous = await first('SELECT kind,load_id,tractor_id,driver_id,amount,day FROM ledger WHERE request_id=?', data.request_id)
    if (values.some((v,i) => v !== previous[['kind','load_id','tractor_id','driver_id','amount','day'][i]])) fail(409, 'This entry was already saved with different details')
  }
  return { ok: true }
}
