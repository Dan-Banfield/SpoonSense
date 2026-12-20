import { pubs, board } from '../../service.js'

let directory
let expires = 0

export async function onRequestGet({ request }) {
  const path = new URL(request.url).pathname
  const prefix = '/api/board/'
  const id = path.startsWith(prefix) && path.slice(prefix.length)
  if (path !== '/api/pubs' && !id) return new Response(null, { status: 404 })
  try {
    if (!directory || Date.now() >= expires) {
      directory = await pubs()
      expires = Date.now() + 300000
    }
    if (id && !directory.some(pub => pub.id === id)) return new Response(null, { status: 404 })
    return Response.json(id ? await board(id) : directory, {
      headers: { 'Cache-Control': 'no-store' }
    })
  } catch (error) {
    console.error(error.message)
    return new Response(null, { status: 502 })
  }
}
