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
  async function call(path, data, cookie, range) {
    const multipart = data instanceof FormData && new Response(data)
    const bytes = multipart ? Buffer.from(await multipart.arrayBuffer()) : Buffer.from(JSON.stringify(data || {}))
    const req = Readable.from(data ? [bytes] : [])
    Object.assign(req, { url: '/api/' + path, method: data ? 'POST' : 'GET',
      socket: { remoteAddress: 'localhost' }, headers: { range, 'content-type': multipart ? multipart.headers.get('content-type') : 'application/json', cookie } })
    const result = {}
    await handler(req, { setHeader(k, v) { if (k === 'Set-Cookie') result.cookie = v.split(';')[0] },
      writeHead(status, headers) { result.status = status; result.headers = headers }, end(body) { result.data = body === undefined || Buffer.isBuffer(body) ? body : JSON.parse(body) } })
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
  const form = new FormData()
  form.set('requestId', randomUUID())
  form.set('tractor', String(link.tractor))
  form.set('captured', '2026-01-01T20:00:00Z')
  const jpeg = Buffer.from([255,216,255,217])
  const sound = Buffer.from('recording')
  form.set('photo', new Blob([jpeg], { type: 'image/jpeg' }), 'photo.jpg')
  form.set('audio', new Blob([sound], { type: 'audio/webm' }), 'voice.webm')
  assert.equal((await call('loads', form, two)).status, 403)
  const [original, retry] = await Promise.all([call('loads', form, one), call('loads', form, one)])
  assert.equal(original.status, 200)
  assert.deepEqual(original.data, retry.data)
  handler = await createAccountsHandler()
  const recent = (await call('loads', null, one)).data
  assert.equal(recent.length, 1)
  assert.equal(recent[0].load_day, '2026-01-02')
  assert.equal(recent[0].latitude, null)
  assert.notEqual(recent[0].captured_at, recent[0].received_at)
  assert.deepEqual((await call('loads', null, two)).data, [])
  const finance = data => call('owner/finance', data, owner)
  const load = recent[0].id
  const receipt = { kind:'receipt', load, amount:'500', day:'2026-01-04', request_id:randomUUID() }
  assert.equal((await call('owner/finance', receipt, one)).status, 403)
  assert.equal((await finance({kind:'charge', load, amount:'2000'})).status, 200)
  assert.equal((await finance(receipt)).status, 200)
  assert.equal((await finance(receipt)).status, 200)
  assert.deepEqual((await call('loads', null, one)).data[0].customer_payment, {
    charge: 200000, received: 50000, settled: false, final_charge: null, outstanding: 150000, overpayment: 0
  })
  assert.deepEqual((await call('loads', null, two)).data, [])
  for (const kind of ['fuel','payout']) {
    assert.equal((await finance({...link, load:kind === 'payout' ? load : null, kind, amount:'12.50', day:receipt.day, request_id:randomUUID()})).status, 200)
  }
  assert.equal((await finance({...receipt, kind:'fuel'})).status, 400)
  assert.equal((await finance({...receipt, kind:'payout', load:null, ...link})).status, 400)
  assert.equal((await call('owner/finance?to=2026-01-02', null, owner)).data.history.length, 2)
  for (const [kind, amount] of [['miscellaneous', '30.50'], ['dumping', '80']]) {
    const expense = { ...receipt, kind, amount, request_id: randomUUID() }
    if (kind === 'miscellaneous') {
      expense.description = '  Extra loading help  '
      assert.equal((await finance({ ...expense, description: 'x'.repeat(501) })).status, 400)
    }
    assert.equal((await finance({ ...expense, load: null })).status, 400)
    assert.equal((await finance(expense)).status, 200)
    assert.equal((await finance(expense)).status, 200)
    assert.equal((await finance({ ...expense, amount: '99' })).status, 409)
  }
  handler = await createAccountsHandler()
  const report = (await finance()).data
  assert.deepEqual(report.totals, {charge:200000,receipt:50000,payout:1250,fuel:1250,outstanding:150000,overpayment:0,miscellaneous:3050,dumping:8000})
  assert.deepEqual(report.summary, { driverOutstanding: 0, operatingExpenses: 12300, netCash: 36450 })
  assert.equal(report.history.filter(entry => entry.load_id === load && ['miscellaneous', 'dumping'].includes(entry.kind)).length, 2)
  assert.equal(report.history.find(entry => entry.kind === 'miscellaneous').description, 'Extra loading help')
  assert.equal(report.history.find(entry => entry.kind === 'dumping').description, null)
  const loadDayReport = (await call('owner/finance?to=2026-01-02', null, owner)).data
  assert.equal(loadDayReport.history.length, 4)
  assert.equal(loadDayReport.totals.dumping, 0)
  assert.equal(loadDayReport.summary.netCash, 0)
  assert.equal((await call('owner/finance?to=2026-01-02', null, owner)).data.totals.receipt, 0)
  assert.equal((await finance({...receipt, amount:'1500', expected_outstanding:150000, request_id:randomUUID()})).status, 200)
  assert.equal((await finance()).data.loads[0].outstanding, 0)
  await finance({...receipt, amount:'0.50', request_id:randomUUID()})
  assert.equal((await finance()).data.loads[0].overpayment, 50)
  assert.equal((await call('driver/pay', null, owner)).status, 403)
  assert.equal((await call('owner/finance', {kind:'driver_pay', load, amount:'100'}, one)).status, 403)
  const beforePromise = (await call('driver/pay', null, one)).data
  assert.equal((await finance({kind:'driver_pay', load, amount:'100'})).status, 200)
  const { paid, due, today } = (await call('driver/pay', null, one)).data
  assert.equal(paid, beforePromise.paid)
  assert.equal(due, 8750)
  assert.equal((await finance({kind:'payout', load, amount:'25', day:today, request_id:randomUUID()})).status, 200)
  const driverTotals = (await call('driver/pay', null, one)).data
  assert.equal(driverTotals.due, 6250)
  assert.equal(driverTotals.paid, 3750)
  assert.equal((await call('driver/pay', null, two)).data.due, 0)
  assert.equal((await call('driver/pay', null, two)).data.paid, 0)
  const [paidLoad] = (await call('loads', null, one)).data
  assert.equal(paidLoad.driver_pay, 10000)
  assert.equal(paidLoad.driver_paid, 3750)
  const ownerFinance = (await finance()).data
  assert.equal(ownerFinance.summary.driverOutstanding, 6250)
  assert.equal(ownerFinance.totals.payout, 3750)
  const [ownerPayLoad] = ownerFinance.loads
  assert.equal(ownerPayLoad.driver, drivers.find(driver => driver.id === link.driver).name)
  assert.equal(ownerPayLoad.driver_id, link.driver)
  assert.equal(ownerPayLoad.tractor_id, link.tractor)
  assert.equal(ownerPayLoad.driver_paid, 3750)
  const settlement = { kind:'settle_driver_amount', tractor:link.tractor, driver:link.driver,
    amount:6250, count:1, request_id:randomUUID() }
  assert.equal((await call('owner/finance', settlement, one)).status, 403)
  assert.equal((await finance(settlement)).status, 400)
  assert.equal((await finance({...settlement, amount:6000, payment:2000})).status, 409)
  const partial = {...settlement, payment:2000, request_id:randomUUID()}
  assert.equal((await finance({...partial, from:'2026-01-03', to:'2026-01-09'})).status, 409)
  partial.from = '2026-01-01'
  partial.to = '2026-01-07'
  assert.equal((await finance(partial)).status, 200)
  assert.equal((await finance(partial)).status, 200)
  assert.equal((await call('driver/pay', null, one)).data.due, 4250)
  settlement.amount = settlement.payment = 4250
  assert.equal((await finance(settlement)).status, 200)
  assert.equal((await finance(settlement)).status, 200)
  assert.equal((await call('driver/pay', null, one)).data.due, 0)
  assert.equal((await call('driver/pay', null, one)).data.paid, 10000)
  const register = 'loads/register'
  const reviewPath = 'loads/' + recent[0].id + '/review'
  const preset = { action: 'review_preset', name: 'Repeat sand load', customer: 'Ravi', material: 'M-Sand',
    charge: '2000.50', driver_pay: '450' }
  assert.equal((await call('owner/setup', preset, one)).status, 403)
  assert.equal((await setup({ ...preset, material: '' })).status, 400)
  assert.equal((await setup({ ...preset, driver_pay: '-1' })).status, 400)
  assert.equal((await setup(preset)).status, 200)
  assert.equal((await setup({ ...preset, name: 'repeat sand load', customer: 'Other' })).status, 409)
  handler = await createAccountsHandler()
  const { reviewPresets } = (await setup()).data
  assert.equal(reviewPresets.length, 1)
  assert.equal(reviewPresets[0].customer, preset.customer)
  assert.equal(reviewPresets[0].material, preset.material)
  assert.equal(reviewPresets[0].charge, 200050)
  assert.equal(reviewPresets[0].driver_pay, 45000)
  assert.equal((await setup({ action: 'review_preset', preset_id: reviewPresets[0].id, charge: '', driver_pay: '500' })).status, 200)
  const [updatedPreset] = (await setup()).data.reviewPresets
  assert.equal(updatedPreset.charge, null)
  assert.equal(updatedPreset.driver_pay, 50000)
  const draft = { customer: 'Ravi', material: 'Sand', quantity: '', summary: 'Morning delivery', reviewed: true, version: 0 }
  assert.equal((await call(register, null, one)).status, 403)
  assert.equal((await call(reviewPath, draft, one)).status, 403)
  assert.deepEqual((await call(register + '?to=2026-01-01', null, owner)).data, [])
  assert.deepEqual((await call(register + '?tractor=9999', null, owner)).data, [])
  assert.equal((await call(reviewPath, { ...draft, customer: '   ' }, owner)).status, 400)
  assert.equal((await call(reviewPath, { ...draft, material: '', reviewed: false }, owner)).status, 400)
  assert.equal((await call(reviewPath, draft, owner)).data.version, 1)
  assert.equal((await call(reviewPath, draft, owner)).status, 409)
  handler = await createAccountsHandler()
  const [reviewed] = (await call(register + '?from=2026-01-02&to=2026-01-02&tractor=' + link.tractor, null, owner)).data
  assert.equal(reviewed.summary, draft.summary)
  assert.equal(reviewed.quantity, null)
  assert.equal(reviewed.reviewed, 1)
  assert.equal((await call(reviewPath, { ...draft, version: 1, reviewed: false }, owner)).data.version, 2)
  for (const [kind, bytes] of [['photo', jpeg], ['audio', sound]]) {
    const path = 'loads/' + recent[0].id + '/' + kind
    assert.deepEqual((await call(path, null, owner)).data, bytes)
    assert.deepEqual((await call(path, null, one)).data, bytes)
    assert.equal((await call(path, null, two)).status, 404)
    assert.equal((await call(path)).status, 401)
  }
  const audioPath = 'loads/' + recent[0].id + '/audio'
  const probe = await call(audioPath, null, owner, 'bytes=0-1')
  assert.equal(probe.status, 206)
  assert.equal(probe.headers['Content-Range'], 'bytes 0-1/' + sound.length)
  assert.equal(probe.headers['Content-Length'], 2)
  assert.deepEqual(probe.data, sound.subarray(0, 2))
  assert.deepEqual((await call(audioPath, null, one, 'bytes=2-')).data, sound.subarray(2))
  assert.deepEqual((await call(audioPath, null, owner, 'bytes=-3')).data, sound.subarray(-3))
  assert.equal((await call(audioPath, null, owner, 'bytes=9999-')).status, 416)
  assert.equal((await call(audioPath, null, two, 'bytes=0-1')).status, 404)
  form.set('requestId', randomUUID())
  const settlementLoad = (await call('loads', form, one)).data.id
  assert.equal((await finance({ kind: 'charge', load: settlementLoad, amount: '2000' })).status, 200)
  const partialReceipt = { ...receipt, load: settlementLoad, amount: '500', expected_outstanding: 200000, request_id: randomUUID() }
  assert.equal((await finance(partialReceipt)).status, 200)
  assert.ok((await finance()).data.loads.some(row => row.id === settlementLoad && row.outstanding === 150000))
  const finalReceipt = { ...partialReceipt, amount: '1300', accept_as_final: true, request_id: randomUUID() }
  assert.equal((await finance(finalReceipt)).status, 409)
  finalReceipt.expected_outstanding = 150000
  const competingReceipt = { ...finalReceipt, request_id: randomUUID() }
  const results = await Promise.all([finance(finalReceipt), finance(competingReceipt)])
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409])
  handler = await createAccountsHandler()
  assert.equal((await finance(results[0].status === 200 ? finalReceipt : competingReceipt)).status, 200)
  assert.equal((await finance({ ...partialReceipt, request_id: randomUUID() })).status, 409)
  assert.equal((await finance({ kind: 'charge', load: settlementLoad, amount: '2000' })).status, 409)
  const settledReport = (await finance()).data
  const settledLoad = settledReport.loads.find(row => row.id === settlementLoad)
  assert.equal(settledLoad.charge, 200000)
  assert.equal(settledLoad.final_charge, 180000)
  assert.equal(settledLoad.received, 180000)
  assert.equal(settledLoad.outstanding, 0)
  const driverSettled = (await call('loads', null, one)).data.find(row => row.id === settlementLoad)
  assert.deepEqual(driverSettled.customer_payment, {
    charge: 200000, received: 180000, settled: true, final_charge: 180000, outstanding: 0, overpayment: 0
  })
  assert.equal(settledReport.totals.charge, 380000)
  assert.equal(settledReport.totals.receipt, 380050)
  const correction = (entry, kind, fields = {}) => ({
    kind, load: entry.load_id, entry_kind: entry.kind, request_id: entry.request_id,
    previous_amount: entry.amount, previous_day: entry.day, previous_description: entry.description, ...fields
  })
  const finalEntry = settledReport.history.find(entry => entry.load_id === settlementLoad && entry.amount === 130000)
  const editReceipt = correction(finalEntry, 'edit_entry', { amount: '1200', day: finalEntry.day })
  assert.equal((await call('owner/finance', editReceipt, one)).status, 403)
  assert.equal((await finance({ ...editReceipt, load })).status, 409)
  assert.equal((await finance(editReceipt)).status, 200)
  assert.equal((await finance(editReceipt)).status, 409)
  const editedReport = (await finance()).data
  assert.equal(editedReport.loads.find(row => row.id === settlementLoad).final_charge, 170000)
  assert.equal(editedReport.summary.netCash, settledReport.summary.netCash - 10000)
  const editedReceipt = editedReport.history.find(entry => entry.request_id === finalEntry.request_id)
  assert.equal((await finance(correction(editedReceipt, 'delete_entry'))).status, 200)
  const reopenedReport = (await finance()).data
  assert.equal(reopenedReport.loads.find(row => row.id === settlementLoad).outstanding, 150000)
  const driverReopened = (await call('loads', null, one)).data.find(row => row.id === settlementLoad)
  assert.equal(driverReopened.customer_payment.settled, false)
  assert.equal(driverReopened.customer_payment.outstanding, 150000)
  assert.equal((await finance(results[0].status === 200 ? finalReceipt : competingReceipt)).status, 409)

  const dumping = reopenedReport.history.find(entry => entry.kind === 'dumping')
  assert.equal((await finance(correction(dumping, 'edit_entry', { amount: '60', day: dumping.day }))).status, 200)
  assert.equal((await finance()).data.totals.dumping, 6000)
  assert.equal((await finance(correction({ ...dumping, amount: 6000 }, 'delete_entry'))).status, 200)
  assert.equal((await finance()).data.totals.dumping, 0)
  const payout = reopenedReport.history.find(entry => entry.kind === 'payout' && entry.day <= today)
  const driverBeforeDeletion = (await call('driver/pay', null, one)).data
  assert.equal((await finance(correction(payout, 'delete_entry'))).status, 200)
  const driverAfterDeletion = (await call('driver/pay', null, one)).data
  assert.equal(driverAfterDeletion.paid, driverBeforeDeletion.paid - payout.amount)
  assert.equal((await finance()).data.totals.payout, reopenedReport.totals.payout - payout.amount)
  assert.deepEqual((await call(audioPath, null, owner)).data, sound)
  const presetReview = { ...draft, customer: preset.customer, material: preset.material, preset_id: updatedPreset.id }
  const settlementReview = 'loads/' + settlementLoad + '/review'
  assert.equal((await call(settlementReview, { ...presetReview, customer: 'Wrong customer' }, owner)).status, 400)
  assert.equal((await call(settlementReview, presetReview, owner)).status, 200)
  const savedReview = (await call(register, null, owner)).data.find(row => row.id === settlementLoad)
  assert.equal(savedReview.preset_id, updatedPreset.id)
  form.set('requestId', randomUUID())
  form.set('captured', '2026-01-03T20:00:00Z')
  const newerLoad = (await call('loads', form, one)).data.id
  assert.equal((await call('loads/' + newerLoad + '/review', presetReview, owner)).status, 200)
  assert.equal((await finance({ kind: 'charge', load: newerLoad, amount: '1000' })).status, 200)

  const batchDay = '2026-01-07'
  const batch = { kind: 'settle_preset_customer', preset_id: updatedPreset.id, amount: '1800', day: batchDay,
    expected_outstanding: 250000, expected_count: 2, request_id: randomUUID() }
  assert.equal((await call('owner/preset-payments', null, one)).status, 403)
  assert.equal((await call('owner/finance', batch, one)).status, 403)
  assert.equal((await finance({ ...batch, amount: '2500.01' })).status, 400)
  assert.equal((await finance({ ...batch, expected_count: 1 })).status, 409)
  assert.equal((await finance(batch)).data.allocations, 2)
  assert.equal((await finance(batch)).data.allocations, 2)
  const presetReport = (await call('owner/preset-payments', null, owner)).data
  assert.deepEqual(presetReport, [{
    preset_id: updatedPreset.id, name: preset.name, load_count: 2, received: 230000, outstanding: 70000, unpaid_count: 1
  }])
  const batched = (await finance()).data.history.filter(entry => entry.day === batchDay)
  assert.equal(batched.find(entry => entry.load_id === settlementLoad).amount, 150000)
  assert.equal(batched.find(entry => entry.load_id === newerLoad).amount, 30000)
  assert.deepEqual((await call('driver/pay', null, one)).data.presetPayments, presetReport)
  assert.deepEqual((await call('driver/pay', null, two)).data.presetPayments, [])
  await setup({ action: 'unassign', ...link })
  assert.deepEqual((await call('driver', null, one)).data.tractors, [])
  await call('logout', {}, one)
  assert.equal((await call('me', null, one)).status, 401)
})
