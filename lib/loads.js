const istDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })
const columns = 'l.id,l.captured_at,l.received_at,l.load_day,l.latitude,l.longitude,l.accuracy,t.name tractor,u.name driver'

export async function handleLoads({ path, method, req, res, user, query, first, rows, body, json, fail }) {
  const owner = user.role === 'owner'
  if (method === 'GET' && path === '/api/loads') {
    const records = await rows(`SELECT ${columns} FROM loads l JOIN tractors t ON l.tractor_id=t.id
      JOIN users u ON l.driver_id=u.id WHERE (?=1 OR l.driver_id=?) ORDER BY l.id DESC LIMIT 20`, Number(owner), user.id)
    return json(res, records)
  }
  const media = path.match(/^\/api\/loads\/(\d+)\/(photo|audio)$/)
  if (method === 'GET' && media) {
    const kind = media[2]
    const record = await first(`SELECT ${kind} AS bytes,audio_type FROM loads WHERE id=? AND (?=1 OR driver_id=?)`,
      Number(media[1]), Number(owner), user.id)
    if (!record) fail(404, 'Media unavailable')
    res.writeHead(200, { 'Content-Type': kind === 'photo' ? 'image/jpeg' : record.audio_type,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
    return res.end(Buffer.from(record.bytes))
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
