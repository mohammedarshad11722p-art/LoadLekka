import { customerBalance, customerPaymentColumns } from './finance.js'

const istDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })
const columns = 'l.id,l.captured_at,l.received_at,l.load_day,l.latitude,l.longitude,l.accuracy,t.name tractor,u.name driver'

export async function handleLoads({ path, method, req, res, user, query, first, rows, body, json, fail }) {
  const owner = user.role === 'owner'
  if (method === 'GET' && path === '/api/loads') {
    if (!owner) {
      const loads = await rows(`SELECT ${columns},dp.amount driver_pay, COALESCE((
        SELECT SUM(amount) FROM ledger WHERE load_id=l.id AND driver_id=l.driver_id AND kind='payout' AND day<=? AND voided=0
      ),0) driver_paid,${customerPaymentColumns}
      FROM loads l JOIN tractors t ON l.tractor_id=t.id JOIN users u ON l.driver_id=u.id
      LEFT JOIN driver_pay dp ON dp.load_id=l.id LEFT JOIN charges c ON c.load_id=l.id
      WHERE l.driver_id=? ORDER BY l.id DESC LIMIT 20`, istDay.format(new Date()), user.id)
      return json(res, loads.map(({ charge, received, settled, ...load }) => {
        const balance = customerBalance({ charge, received, settled })
        return { ...load, customer_payment: { charge, received, settled: Boolean(settled), ...balance } }
      }))
    }
    const records = await rows(`SELECT ${columns} FROM loads l JOIN tractors t ON l.tractor_id=t.id
      JOIN users u ON l.driver_id=u.id WHERE (?=1 OR l.driver_id=?) ORDER BY l.id DESC LIMIT 20`, Number(owner), user.id)
    return json(res, records)
  }
  if (path === '/api/loads/register' && method === 'GET') {
    if (!owner) fail(403, 'Owner access required')
    const params = new URL(req.url, 'http://localhost').searchParams
    const tractor = params.get('tractor') || null
    const from = params.get('from') || '0001-01-01'
    const to = params.get('to') || '9999-12-31'
    const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value)
    if (!validDay(from) || !validDay(to) || from > to) fail(400, 'Invalid date range')
    if (tractor && !/^[1-9]\d*$/.test(tractor)) fail(400, 'Invalid tractor')
    const records = await rows(`SELECT ${columns},r.customer,r.material,r.quantity,r.summary,r.preset_id,
      COALESCE(r.reviewed,0) reviewed,COALESCE(r.version,0) version
      FROM loads l JOIN tractors t ON t.id=l.tractor_id JOIN users u ON u.id=l.driver_id
      LEFT JOIN load_reviews r ON r.load_id=l.id
      WHERE (? IS NULL OR l.tractor_id=?) AND l.load_day BETWEEN ? AND ?
      ORDER BY l.captured_at DESC,l.id DESC`, tractor, tractor, from, to)
    return json(res, records)
  }
  const location = path.match(/^\/api\/loads\/(\d+)\/address$/)
  if (method === 'GET' && location) {
    const load = await first('SELECT latitude,longitude FROM loads WHERE id=? AND (?=1 OR driver_id=?)',
      Number(location[1]), Number(owner), user.id)
    if (!load) fail(404, 'Load unavailable')
    const key = process.env.GEOAPIFY_API_KEY
    if (!key || load.latitude == null || load.longitude == null) return json(res, { address: null })
    const params = new URLSearchParams({ lat: load.latitude, lon: load.longitude, format: 'json', apiKey: key })
    try {
      const response = await fetch('https://api.geoapify.com/v1/geocode/reverse?' + params, {
        signal: AbortSignal.timeout(5000)
      })
      if (response.ok) {
        const { results } = await response.json()
        return json(res, { address: results?.[0]?.formatted || null })
      }
    } catch {
      // The saved coordinates are available when the provider cannot resolve an address.
    }
    return json(res, { address: null })
  }
  const review = path.match(/^\/api\/loads\/(\d+)\/review$/)
  if (review && method === 'POST') {
    if (!owner) fail(403, 'Owner access required')
    let data
    try { data = JSON.parse(await body(req)) } catch { fail(400, 'Invalid review') }
    if (!data || typeof data.reviewed !== 'boolean' || !Number.isSafeInteger(data.version) || data.version < 0) fail(400, 'Invalid review')
    const values = ['customer','material','quantity','summary'].map(key => {
      if (typeof data[key] !== 'string' || data[key].length > (key === 'summary' ? 1200 : 200)) fail(400, 'Invalid ' + key)
      return data[key].trim() || null
    })
    if (!values[0] || !values[1]) fail(400, 'Customer name and material are required')
    const preset = data.preset_id ?? null
    if (preset !== null && (!Number.isSafeInteger(preset) || preset < 1 ||
      !await first('SELECT id FROM load_review_presets WHERE id=? AND customer=?', preset, values[0]))) {
      fail(400, 'The selected preset must match the customer. Clear the preset to use another customer.')
    }
    const load = Number(review[1])
    if (!await first('SELECT id FROM loads WHERE id=?', load)) fail(404, 'Load unavailable')
    const result = await query(`INSERT INTO load_reviews(load_id,customer,material,quantity,summary,reviewed,version,preset_id)
      SELECT ?,?,?,?,?,?,1,? WHERE ?=0 OR EXISTS(SELECT 1 FROM load_reviews WHERE load_id=?)
      ON CONFLICT(load_id) DO UPDATE SET customer=excluded.customer,material=excluded.material,
      quantity=excluded.quantity,summary=excluded.summary,reviewed=excluded.reviewed,version=load_reviews.version+1,
      preset_id=CASE WHEN ?=1 AND load_reviews.customer=excluded.customer THEN load_reviews.preset_id ELSE excluded.preset_id END
      WHERE load_reviews.version=?`, load,...values,Number(data.reviewed),preset,data.version,load,
    Number(!Object.hasOwn(data, 'preset_id')),data.version)
    if (!result.rowsAffected) fail(409, 'Review changed in another tab. Refresh before saving.')
    return json(res, { version: data.version + 1 })
  }
  const media = path.match(/^\/api\/loads\/(\d+)\/(photo|audio)$/)
  if (method === 'GET' && media) {
    const kind = media[2]
    const record = await first(`SELECT ${kind} AS bytes,audio_type FROM loads WHERE id=? AND (?=1 OR driver_id=?)`,
      Number(media[1]), Number(owner), user.id)
    if (!record) fail(404, 'Media unavailable')
    const bytes = Buffer.from(record.bytes)
    const headers = { 'Content-Type': kind === 'photo' ? 'image/jpeg' : record.audio_type,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
    if (kind === 'audio') {
      headers['Accept-Ranges'] = 'bytes'
      const range = /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range || '')
      if (range && (range[1] || range[2])) {
        const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]))
        const end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1
        if (start > end) {
          res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + bytes.length, 'Content-Length': 0 })
          return res.end()
        }
        res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
          'Content-Length': end - start + 1 })
        return res.end(bytes.subarray(start, end + 1))
      }
    }
    res.writeHead(200, { ...headers, 'Content-Length': bytes.length })
    return res.end(bytes)
  }
  if (method !== 'POST' || path !== '/api/loads') fail(404, 'Unknown load operation')
  if (owner) fail(403, 'Driver access required')
  const bytes = await body(req, 1000000)
  let form
  try {
    form = await new Request('http://localhost', { method, headers: { 'Content-Type': req.headers['content-type'] }, body: bytes }).formData()
  } catch { fail(400, 'Invalid upload') }
  const key = form.get('requestId')
  if (typeof key !== 'string' || !/^[0-9a-f-]{36}$/.test(key)) fail(400, 'Invalid submission ID')
  const saved = () => first('SELECT id FROM loads WHERE driver_id=? AND request_id=?', user.id, key)
  const prior = await saved()
  if (prior) return json(res, prior)
  const tractor = Number(form.get('tractor'))
  const captured = new Date(form.get('captured') || 'invalid')
  if (!Number.isSafeInteger(tractor) || isNaN(captured) || +captured > Date.now() + 600000) fail(400, 'Invalid tractor or capture time')
  const gps = ['latitude','longitude','accuracy'].map(field => form.has(field) ? Number(form.get(field) || NaN) : null)
  if (!gps.every(x => x === null) && !(gps.every(Number.isFinite) && Math.abs(gps[0]) <= 90 &&
    Math.abs(gps[1]) <= 180 && gps[2] >= 0)) fail(400, 'Invalid GPS')
  const photo = form.get('photo'), audio = form.get('audio')
  if (!(photo instanceof File && audio instanceof File) || photo.size + audio.size > 900000 || !audio.size) fail(400, 'Invalid media size')
  const jpeg = Buffer.from(await photo.arrayBuffer())
  if (photo.type !== 'image/jpeg' || jpeg.length < 3 || jpeg.readUIntBE(0, 3) !== 0xffd8ff) fail(400, 'Invalid photo')
  const type = audio.type.split(';')[0]
  if (!['audio/webm','audio/mp4','audio/ogg'].includes(type)) fail(400, 'Unsupported audio')
  await query(`INSERT INTO loads(driver_id,tractor_id,request_id,captured_at,received_at,load_day,latitude,longitude,accuracy,photo,audio,audio_type)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM assignments WHERE driver_id=? AND tractor_id=?)
    ON CONFLICT(driver_id,request_id) DO NOTHING`, user.id, tractor, key, captured.toISOString(), new Date().toISOString(),
    istDay.format(captured), ...gps, jpeg, Buffer.from(await audio.arrayBuffer()), type, user.id, tractor)
  const result = await saved()
  if (!result) fail(403, 'Tractor assignment required')
  return json(res, result)
}
