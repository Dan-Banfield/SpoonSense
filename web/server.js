import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { pubs, board } from './service.js'

const assets = new Map()
for (const [file, type] of Object.entries({
  'index.html': 'text/html',
  'app.js': 'text/javascript',
  'style.css': 'text/css',
  'spoon.png': 'image/png',
  'icon.png': 'image/png',
  'nunito.woff2': 'font/woff2',
  'Nunito-LICENSE.txt': 'text/plain',
})) {
  assets.set('/' + file, { type, body: readFileSync(new URL('./public/' + file, import.meta.url)) })
}

let venues,
  expires = 0
const pending = new Map()
async function shared(id, load) {
  if (!pending.has(id))
    pending.set(
      id,
      load().finally(() => pending.delete(id)),
    )
  return pending.get(id)
}

async function directory() {
  if (Date.now() >= expires) {
    venues = await shared('pubs', pubs)
    expires = Date.now() + 300000
  }
  return venues
}

createServer(async (req, res) => {
  const path = req.url.split('?')[0]
  const asset = assets.get(path === '/' ? '/index.html' : path)
  res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'")
  res.setHeader('Cache-Control', asset ? 'no-cache' : 'no-store')
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
  if (asset) return res.writeHead(200, { 'Content-Type': asset.type }).end(asset.body)
  try {
    let result
    if (path === '/api/pubs') result = await directory()
    else if (path.startsWith('/api/board/')) {
      const id = path.slice('/api/board/'.length)
      if (!(await directory()).some((p) => p.id === id)) return res.writeHead(404).end()
      result = await shared(id, () => board(id))
    } else return res.writeHead(404).end()
    let body = JSON.stringify(result)
    if (req.headers['accept-encoding']?.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip')
      body = gzipSync(body, { level: 1 })
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(body)
  } catch (error) {
    console.error(error.message)
    res.writeHead(502).end()
  }
}).listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '0.0.0.0')
