import { createSign } from 'node:crypto'

async function authorize() {
  if (process.env.SPEECH_PROVIDER !== 'google') throw new Error('Speech provider is disabled')
  const credentials = JSON.parse(process.env.GOOGLE_CREDENTIALS_JSON)
  const location = process.env.GOOGLE_SPEECH_LOCATION || 'eu'
  const model = process.env.GOOGLE_SPEECH_MODEL || 'chirp_3'
  if (!/^[a-z][a-z0-9-]*$/.test(location)) throw new Error('Invalid speech region')
  const tokenUrl = 'https://oauth2.googleapis.com/token'
  const issued = Math.floor(Date.now() / 1000)
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const header = encode({ alg: 'RS256', typ: 'JWT' })
  const claims = encode({
    iss: credentials.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: tokenUrl, iat: issued, exp: issued + 3600
  })
  const unsigned = header + '.' + claims
  const signature = createSign('RSA-SHA256').update(unsigned).sign(credentials.private_key, 'base64url')
  const token = await fetch(tokenUrl, {
    method: 'POST', signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + signature
    })
  })
  if (!token.ok) throw new Error('Speech authentication failed (' + token.status + ')')
  const { access_token } = await token.json()
  return { access_token, credentials, location, model }
}

export async function transcribe(audio) {
  const { access_token, credentials, location, model } = await authorize()
  const host = location === 'global' ? 'speech.googleapis.com' : location + '-speech.googleapis.com'
  const endpoint = 'https://' + host + '/v2/projects/' + encodeURIComponent(credentials.project_id) +
    '/locations/' + location + '/recognizers/_:recognize'
  const response = await fetch(endpoint, {
    method: 'POST', signal: AbortSignal.timeout(60000),
    headers: { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      config: { autoDecodingConfig: {}, languageCodes: ['kn-IN'], model },
      content: Buffer.from(audio).toString('base64')
    })
  })
  if (!response.ok) throw new Error('Speech recognition failed (' + response.status + ')')
  const { results } = await response.json()
  const transcript = results?.map(result => result.alternatives?.[0]?.transcript).filter(Boolean).join(' ').trim()
  if (!transcript) throw new Error('No speech recognized')
  return transcript
}

export function suggestions(transcript) {
  const extract = pattern => transcript.match(pattern)?.[1]?.trim() || null
  return {
    customer: extract(/(?:ಗ್ರಾಹಕರ ಹೆಸರು|ಆರ್ಡರ್ ಕೊಟ್ಟವರು)\s*[:：]?\s*([^,.।;]+?)(?=\s+(?:ವಸ್ತು|ಪ್ರಮಾಣ)\s*[:：]?|[,.।;]|$)/u),
    material: extract(/(?:ವಸ್ತು|ಸಾಮಗ್ರಿ)\s*[:：]?\s*([^,.।;]+?)(?=\s+ಪ್ರಮಾಣ\s*[:：]?|[,.।;]|$)/u)
      || extract(/(ಎಂ ಸ್ಯಾಂಡ್|ಮರಳು|ಜಲ್ಲಿ|ಇಟ್ಟಿಗೆ|ಸಿಮೆಂಟ್|ಮಣ್ಣು|ಕಲ್ಲು)/u),
    quantity: extract(/([0-9೦-೯]+(?:[.,][0-9೦-೯]+)?\s*(?:ಟನ್|ಕೆಜಿ|ಕಿಲೋ|ಚೀಲ|ಘನ ಅಡಿ|ಲೋಡ್|ಯೂನಿಟ್))/u)
  }
}

export async function translate(transcript) {
  const { access_token, credentials } = await authorize()
  const url = 'https://translation.googleapis.com/v3/projects/' + encodeURIComponent(credentials.project_id) + '/locations/global:translateText'
  const response = await fetch(url, {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [transcript], mimeType: 'text/plain', sourceLanguageCode: 'kn', targetLanguageCode: 'en' })
  })
  if (!response.ok) throw Error('Translation unavailable')
  const text = (await response.json()).translations?.[0]?.translatedText?.trim()
  if (!text) throw Error('Empty translation')
  return text
}

export async function processNote(id, query, first, recognize = transcribe, english = translate) {
  const started = Date.now()
  const claimed = await query(`INSERT INTO load_speech(load_id,started,status) VALUES (?,?,'processing')
    ON CONFLICT(load_id) DO UPDATE SET status='processing',started=excluded.started
    WHERE status='failed' OR (status='processing' AND started<?)`, id, started, started - 180000)
  if (!claimed.rowsAffected) return
  try {
    let { transcript } = await first('SELECT transcript FROM load_speech WHERE load_id=?', id)
    if (!transcript) {
      const {audio} = await first('SELECT audio FROM loads WHERE id=?', id)
      transcript = await recognize(audio)
      await query('UPDATE load_speech SET transcript=? WHERE load_id=? AND started=?', transcript,id,started)
    }
    const translation = await english(transcript)
    await query("UPDATE load_speech SET status='ready',translation=? WHERE load_id=? AND started=?", translation,id,started)
  } catch {
    await query("UPDATE load_speech SET status='failed' WHERE load_id=? AND started=?", id,started)
  }
}
