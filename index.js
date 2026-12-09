import { createServer } from 'node:http'

import { renderView } from './public/ui.js'

export function handleRequest(request, response) {
  const url = new URL(request.url, 'http://localhost')
  const path = url.pathname
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Cache-Control', 'no-store')
  if (request.method === 'GET' && path === '/health') {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({ ok: true, service: 'LoadLekka' }))
    return
  }
  const page = request.method === 'GET' && renderView(path, url.searchParams.get('lang'))
  if (page) {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    response.end(page)
    return
  }
  response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
  response.end('Not found')
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 3000)
  createServer(handleRequest).listen(port, '0.0.0.0', () => console.log('LoadLekka listening on port ' + port))
}
