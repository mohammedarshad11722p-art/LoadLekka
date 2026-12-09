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
