import { onRequestGet } from './functions/api/[[path]].js'

// Workers serves matching static assets before falling through to this handler.
export default {
  fetch(request) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return new Response(null, { status: 404 })
    if (request.method !== 'GET') return new Response(null, { status: 405 })
    return onRequestGet({ request })
  },
}
