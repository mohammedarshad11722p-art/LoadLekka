const istDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })
const expenseKinds = ['miscellaneous', 'dumping']
const financeEntries = `WITH finance_entries AS (
  SELECT request_id,kind,load_id,tractor_id,driver_id,amount,day,NULL AS description,rowid AS entry_order FROM ledger
  WHERE voided=0
  UNION ALL
  SELECT request_id,kind,load_id,tractor_id,NULL,amount,day,description,rowid FROM load_expenses
  WHERE voided=0
)`

export const customerPaymentColumns = `c.amount charge,
  EXISTS(SELECT 1 FROM ledger WHERE load_id=l.id AND kind='receipt' AND final_receipt=1 AND voided=0) settled,
  COALESCE((SELECT SUM(amount) FROM ledger WHERE load_id=l.id AND kind='receipt' AND voided=0),0) received`

export function customerBalance({ charge, received, settled }) {
  const final_charge = settled ? received : null
  const bill = final_charge ?? charge
  return {
    final_charge,
    outstanding: bill === null ? null : Math.max(0, bill - received),
    overpayment: bill === null ? 0 : Math.max(0, received - bill)
  }
}

const presetLoads = condition => `preset_loads AS (
  SELECT p.id preset_id,p.name,l.id,l.tractor_id,l.captured_at,${customerPaymentColumns}
  FROM load_reviews r JOIN load_review_presets p ON p.id=r.preset_id
  JOIN loads l ON l.id=r.load_id LEFT JOIN charges c ON c.load_id=l.id
  WHERE ${condition}
)`
const presetDue = 'CASE WHEN settled=1 THEN 0 ELSE MAX(0,COALESCE(charge,0)-received) END'

export function presetCustomerPayments(rows, driverId = null) {
  return rows(`WITH ${presetLoads('(? IS NULL OR l.driver_id=?)')}
    SELECT preset_id,name,COUNT(*) load_count,SUM(received) received,
      SUM(${presetDue}) outstanding,SUM(CASE WHEN ${presetDue}>0 THEN 1 ELSE 0 END) unpaid_count
    FROM preset_loads GROUP BY preset_id,name ORDER BY name`, driverId, driverId)
}

function validDay(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false
  const parsed = new Date(value + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value)
}

function entryAmount(value, requireValue) {
  requireValue(/^\d{1,9}(\.\d{1,2})?$/.test(String(value)), 'Enter a rupee amount with up to two decimal places')
  return Math.round(Number(value) * 100)
}

function expenseDescription(data, kind, requireValue) {
  const description = kind === 'miscellaneous' ? data.description ?? '' : ''
  requireValue(typeof description === 'string' && description.trim().length <= 500, 'Enter a description of up to 500 characters')
  return description.trim() || null
}

export async function finance({ method, url, data, query, first, rows, requireValue, fail }) {
  if (method === 'GET') {
    const from = url.searchParams.get('from') || '0001-01-01'
    const to = url.searchParams.get('to') || '9999-12-31'
    const tractor = url.searchParams.get('tractor') || null
    requireValue(validDay(from) && validDay(to) && from <= to, 'Check the date range')
    const args = [tractor, tractor, from, to]
    const loads = await rows(`SELECT l.id,l.load_day,t.name tractor,l.tractor_id,l.driver_id,u.name driver,r.customer,dp.amount driver_pay,
      COALESCE((SELECT SUM(amount) FROM ledger WHERE load_id=l.id AND driver_id=l.driver_id AND kind='payout' AND voided=0),0) driver_paid,
      ${customerPaymentColumns}
      FROM loads l JOIN tractors t ON t.id=l.tractor_id JOIN users u ON u.id=l.driver_id LEFT JOIN load_reviews r ON r.load_id=l.id
      LEFT JOIN charges c ON c.load_id=l.id LEFT JOIN driver_pay dp ON dp.load_id=l.id WHERE (? IS NULL OR l.tractor_id=?) AND l.load_day BETWEEN ? AND ?
      ORDER BY l.load_day DESC,l.id DESC`, ...args)
    const entries = await rows(`${financeEntries}
      SELECT x.request_id,x.kind,x.load_id,x.tractor_id,x.driver_id,x.amount,x.day,x.description,t.name tractor,u.name driver
      FROM finance_entries x JOIN tractors t ON t.id=x.tractor_id
      LEFT JOIN users u ON u.id=x.driver_id WHERE (? IS NULL OR x.tractor_id=?) AND day BETWEEN ? AND ?
      ORDER BY day DESC,x.entry_order DESC,x.kind`, ...args)
    const totals = { charge: 0, outstanding: 0, overpayment: 0, receipt: 0, payout: 0, fuel: 0, miscellaneous: 0, dumping: 0 }
    let driverOutstanding = 0
    for (const load of loads) {
      Object.assign(load, customerBalance(load))
      totals.charge += load.final_charge ?? load.charge ?? 0
      totals.outstanding += load.outstanding || 0
      totals.overpayment += load.overpayment
      if (load.driver_pay !== null) driverOutstanding += Math.max(0, load.driver_pay - load.driver_paid)
    }
    for (const entry of entries) totals[entry.kind] += entry.amount
    const operatingExpenses = totals.fuel + totals.miscellaneous + totals.dumping
    const netCash = totals.receipt - totals.payout - operatingExpenses
    const history = await rows(`${financeEntries}
      SELECT x.request_id,x.kind,x.load_id,x.tractor_id,x.driver_id,x.amount,x.day,x.description,t.name tractor,u.name driver
      FROM finance_entries x JOIN loads l ON l.id=x.load_id
      JOIN tractors t ON t.id=x.tractor_id LEFT JOIN users u ON u.id=x.driver_id
      WHERE (? IS NULL OR l.tractor_id=?) AND l.load_day BETWEEN ? AND ?
      ORDER BY x.day DESC,x.entry_order DESC,x.kind`, ...args)
    return { loads, entries, totals, history, summary: { driverOutstanding, operatingExpenses, netCash } }
  }
  if (method !== 'POST') fail(405, 'Unsupported method')
  const { kind } = data
  if (kind === 'settle_preset_customer') return settlePresetCustomer({ data, query, first, requireValue, fail })
  if (kind === 'edit_entry' || kind === 'delete_entry') return correctEntry({ data, query, requireValue, fail })
  if (kind === 'settle_driver_amount') return settleDriver({ data, query, first, requireValue, fail })
  const isLoadExpense = expenseKinds.includes(kind)
  requireValue(isLoadExpense || ['charge','driver_pay','receipt','payout','fuel'].includes(kind), 'Choose an entry type')
  const amount = entryAmount(data.amount, requireValue)
  requireValue(amount > 0 || kind === 'charge' || kind === 'driver_pay', 'Amount must be positive')
  const load = data.load ? await first('SELECT id,tractor_id,driver_id FROM loads WHERE id=?', data.load) : null
  requireValue(kind === 'fuel' ? !data.load : load, 'Choose a valid load. Record fuel separately.')
  if (kind === 'driver_pay') {
    await query('INSERT INTO driver_pay VALUES (?,?) ON CONFLICT(load_id) DO UPDATE SET amount=excluded.amount', load.id, amount)
    return { ok: true }
  }
  if (kind === 'charge') {
    const saved = await query(`INSERT INTO charges SELECT ?,? WHERE NOT EXISTS (
      SELECT 1 FROM ledger WHERE load_id=? AND kind='receipt' AND final_receipt=1 AND voided=0
    ) ON CONFLICT(load_id) DO UPDATE SET amount=excluded.amount`, load.id, amount, load.id)
    if (!saved.rowsAffected) fail(409, 'This load has already been settled.')
    return { ok: true }
  }
  const tractor = load?.tractor_id ?? Number(data.tractor)
  const driver = kind === 'payout' ? load?.driver_id ?? Number(data.driver) : null
  requireValue(Number.isSafeInteger(tractor) && await first('SELECT id FROM tractors WHERE id=?', tractor), 'Choose a tractor')
  if (kind === 'payout') requireValue(Number.isSafeInteger(driver) && await first("SELECT id FROM users WHERE id=? AND role='driver'", driver), 'Choose a driver')
  requireValue(validDay(data.day), 'Choose a valid transaction date')
  requireValue(typeof data.request_id === 'string' && /^[a-z0-9-]{16,64}$/i.test(data.request_id), 'Invalid request ID')
  if (kind === 'receipt') return recordReceipt({ data, amount, load, query, first, requireValue, fail })
  const table = isLoadExpense ? 'load_expenses' : 'ledger'
  const entry = { kind, load_id: load?.id ?? null, tractor_id: tractor, amount, day: data.day }
  if (isLoadExpense) entry.description = expenseDescription(data, kind, requireValue)
  if (!isLoadExpense) entry.driver_id = driver
  const columns = Object.keys(entry)
  const placeholders = columns.map(() => '?').join(',')
  const saved = await query(`INSERT INTO ${table}(request_id,${columns.join(',')}) VALUES (?,${placeholders})
    ON CONFLICT(request_id) DO NOTHING`, data.request_id, ...Object.values(entry))
  if (!saved.rowsAffected) {
    const previous = await first(`SELECT ${columns.join(',')} FROM ${table} WHERE request_id=? AND voided=0`, data.request_id)
    if (!previous || columns.some(column => entry[column] !== previous[column])) fail(409, 'This entry was already saved or corrected')
  }
  return { ok: true }
}

async function settlePresetCustomer({ data, query, first, requireValue, fail }) {
  const { preset_id: preset, request_id: requestId, day, expected_outstanding: outstanding, expected_count: count } = data
  requireValue([preset, outstanding, count].every(value => Number.isSafeInteger(value) && value > 0),
    'Choose a preset with unpaid loads')
  requireValue(typeof requestId === 'string' && /^[a-z0-9-]{16,64}$/i.test(requestId), 'Invalid request ID')
  requireValue(validDay(day), 'Choose a valid transaction date')
  const payment = entryAmount(data.amount, requireValue)
  requireValue(payment > 0 && payment <= outstanding, 'Enter a payment up to the outstanding balance')
  const prefix = 'customer:' + requestId + ':'
  const end = prefix.slice(0, -1) + ';'
  const allocationPrefix = prefix + preset + ':'
  const saved = await query(`WITH ${presetLoads('p.id=?')},
    balances AS (SELECT id,tractor_id,captured_at,${presetDue} due FROM preset_loads),
    unpaid AS (
      SELECT id,tractor_id,due,COALESCE(SUM(due) OVER (
        ORDER BY captured_at,id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
      ),0) prior_due FROM balances WHERE due>0
    )
    INSERT INTO ledger(request_id,kind,load_id,tractor_id,amount,day)
    SELECT ? || id,'receipt',id,tractor_id,MIN(due,?-prior_due),? FROM unpaid
    WHERE prior_due<? AND (SELECT SUM(due) FROM unpaid)=? AND (SELECT COUNT(*) FROM unpaid)=?
      AND NOT EXISTS (SELECT 1 FROM ledger WHERE request_id>=? AND request_id<?)`,
  preset, allocationPrefix, payment, day, payment, outstanding, count, prefix, end)
  if (saved.rowsAffected) return { ok: true, allocations: saved.rowsAffected }
  const previous = await first(`SELECT COUNT(*) count,COALESCE(SUM(amount),0) amount,SUM(voided) voided
    FROM ledger WHERE request_id>=? AND request_id<? AND kind='receipt' AND day=?`,
  allocationPrefix, allocationPrefix.slice(0, -1) + ';', day)
  if (previous.count > 0 && previous.amount === payment && previous.voided === 0) {
    return { ok: true, allocations: previous.count }
  }
  fail(409, 'The preset balance or payment has changed. Refresh and check the outstanding amount.')
}

async function correctEntry({ data, query, requireValue, fail }) {
  const { entry_kind: kind, load, request_id: requestId, previous_amount: previousAmount,
    previous_day: previousDay, previous_description: previousDescription } = data
  const isExpense = expenseKinds.includes(kind)
  requireValue(isExpense || kind === 'receipt' || kind === 'payout', 'Choose a valid load entry')
  requireValue(Number.isSafeInteger(load) && load > 0 && typeof requestId === 'string' && requestId.length <= 128 &&
    Number.isSafeInteger(previousAmount) && previousAmount > 0 && validDay(previousDay), 'Invalid entry details')
  const table = isExpense ? 'load_expenses' : 'ledger'
  const conditions = 'request_id=? AND load_id=? AND kind=? AND amount=? AND day=? AND voided=0'
  const match = [requestId, load, kind, previousAmount, previousDay]
  if (isExpense) match.push(previousDescription ?? null)
  const where = conditions + (isExpense ? ' AND description IS ?' : '')
  let saved
  if (data.kind === 'delete_entry') {
    saved = await query(`UPDATE ${table} SET voided=1 WHERE ${where}`, ...match)
  } else {
    const amount = entryAmount(data.amount, requireValue)
    requireValue(amount > 0 && validDay(data.day), 'Enter a positive amount and a valid transaction date')
    const values = [amount, data.day]
    if (isExpense) values.push(expenseDescription(data, kind, requireValue))
    saved = await query(`UPDATE ${table} SET amount=?,day=?${isExpense ? ',description=?' : ''} WHERE ${where}`, ...values, ...match)
  }
  if (!saved.rowsAffected) fail(409, 'This entry has changed. Refresh and check the load.')
  return { ok: true }
}

async function recordReceipt({ data, amount, load, query, first, requireValue, fail }) {
  const { request_id: requestId, day, expected_outstanding: expected = null, accept_as_final: final = false } = data
  requireValue(typeof final === 'boolean' && (expected === null || Number.isSafeInteger(expected) && expected > 0),
    'Invalid receipt details')
  requireValue(!final || (expected !== null && amount < expected), 'Only a short payment can be accepted as final')
  // Compare the displayed balance and save the payment and settlement in one statement.
  const saved = await query(`INSERT INTO ledger(request_id,kind,load_id,tractor_id,amount,day,final_receipt)
    SELECT ?,'receipt',?,?,?,?,? WHERE NOT EXISTS (
      SELECT 1 FROM ledger WHERE load_id=? AND kind='receipt' AND final_receipt=1 AND voided=0
    ) AND (? IS NULL OR ? = (
      SELECT amount - COALESCE((SELECT SUM(amount) FROM ledger WHERE load_id=? AND kind='receipt' AND voided=0),0)
      FROM charges WHERE load_id=?
    )) ON CONFLICT(request_id) DO NOTHING`,
  requestId, load.id, load.tractor_id, amount, day, Number(final), load.id, expected, expected, load.id, load.id)
  if (saved.rowsAffected) return { ok: true }
  const previous = await first('SELECT kind,load_id,amount,day,final_receipt FROM ledger WHERE request_id=? AND voided=0', requestId)
  if (previous?.kind === 'receipt' && previous.load_id === load.id && previous.amount === amount &&
    previous.day === day && previous.final_receipt === Number(final)) return { ok: true }
  fail(409, 'The receipt or outstanding balance has changed. Refresh and check the load.')
}

async function settleDriver({ data, query, first, requireValue, fail }) {
  const { tractor, driver, amount, count, payment, request_id: requestId } = data
  requireValue([tractor, driver, amount, count, payment].every(value => Number.isSafeInteger(value) && value > 0),
    'Choose a tractor and driver with an outstanding balance')
  requireValue(payment <= amount, 'Payment cannot exceed the outstanding balance')
  requireValue(typeof requestId === 'string' && /^[a-z0-9-]{16,64}$/i.test(requestId), 'Invalid request ID')
  const from = data.from || '0001-01-01'
  const to = data.to || '9999-12-31'
  requireValue(validDay(from) && validDay(to) && from <= to, 'Check the date range')
  const day = istDay.format(new Date())
  const prefix = 'settle:' + requestId + ':'
  // Calculate and settle all matching balances in a single atomic statement.
  const saved = await query(`WITH balances AS (
    SELECT l.id,l.load_day, dp.amount - COALESCE((
      SELECT SUM(amount) FROM ledger WHERE load_id=l.id AND driver_id=l.driver_id AND kind='payout' AND voided=0
    ),0) AS due
    FROM loads l JOIN driver_pay dp ON dp.load_id=l.id WHERE l.tractor_id=? AND l.driver_id=? AND l.load_day BETWEEN ? AND ?
  ), unpaid AS (
    SELECT id,due,COALESCE(SUM(due) OVER (
      ORDER BY load_day,id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
    ),0) AS prior_due FROM balances WHERE due>0
  )
  INSERT INTO ledger(request_id,kind,load_id,tractor_id,driver_id,amount,day)
  SELECT ? || id,'payout',id,?,?,MIN(due,?-prior_due),? FROM unpaid
  WHERE prior_due<? AND (SELECT SUM(due) FROM unpaid)=? AND (SELECT COUNT(*) FROM unpaid)=?
    AND NOT EXISTS (SELECT 1 FROM ledger WHERE request_id>=? AND request_id<?)`,
  tractor, driver, from, to, prefix, tractor, driver, payment, day, payment, amount, count, prefix, prefix.slice(0,-1) + ';')
  if (saved.rowsAffected) return { ok: true }
  const previous = await first(`SELECT COUNT(*) count,COALESCE(SUM(amount),0) amount,SUM(voided) voided FROM ledger
    WHERE request_id>=? AND request_id<? AND tractor_id=? AND driver_id=?`,
  prefix, prefix.slice(0,-1) + ';', tractor, driver)
  if (previous.count > 0 && previous.amount === payment && previous.voided === 0) return { ok: true }
  fail(409, 'Outstanding pay changed. Refresh and check the new total.')
}

export async function driverPay(first, driverId) {
  const today = istDay.format(new Date())
  const { paid } = await first(`SELECT COALESCE(SUM(amount),0) paid FROM ledger
    WHERE kind='payout' AND driver_id=? AND day<=? AND voided=0`, driverId, today)
  const { due } = await first(`SELECT COALESCE(SUM(MAX(0,dp.amount - COALESCE((
    SELECT SUM(amount) FROM ledger WHERE load_id=l.id AND driver_id=l.driver_id AND kind='payout' AND day<=? AND voided=0
  ),0))),0) due FROM loads l JOIN driver_pay dp ON dp.load_id=l.id WHERE l.driver_id=?`, today, driverId)
  return { paid, due, today }
}
