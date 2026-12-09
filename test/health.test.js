import assert from 'node:assert/strict'
import test from 'node:test'
import { handleRequest } from '../index.js'

function request(method, url) {
  const result = { headers: {} }
  handleRequest({ method, url }, {
    setHeader(name, value) { result.headers[name] = value },
    writeHead(status, headers) {
      result.status = status
      Object.assign(result.headers, headers)
    },
    end(body) { result.body = body }
  })
  return result
}

test('health endpoint identifies the running service', () => {
  const response = request('GET', '/health')
  assert.equal(response.status, 200)
  assert.equal(response.headers['Content-Type'], 'application/json; charset=utf-8')
  assert.deepEqual(JSON.parse(response.body), { ok: true, service: 'LoadLekka' })
  assert.equal(request('GET', '/missing').status, 404)
  assert.equal(request('POST', '/health').status, 404)
})

test('mobile layouts expose navigation and keep preview credentials disabled', () => {
  for (const path of ['/', '/preview/driver', '/preview/owner']) {
    const response = request('GET', path)
    assert.equal(response.status, 200)
    assert.match(response.body, /name="viewport"/)
    assert.match(response.body, /<h1>/)
  }
  assert.match(request('GET', '/').body, /fieldset disabled/)
  assert.match(request('GET', '/preview/driver').body, /ಲೋಡ್ ಸೇರಿಸಿ/)
  assert.match(request('GET', '/preview/owner?lang=en').body, /Customer payment/)
})

test('English links preserve the selected language across previews', () => {
  assert.match(request('GET', '/?lang=en').body, /href="\/preview\/driver\?lang=en"/)
  assert.match(request('GET', '/preview/driver?lang=en').body, /Add load/)
  assert.match(request('GET', '/preview/owner').body, /ಗ್ರಾಹಕರ ಪಾವತಿ/)
})
