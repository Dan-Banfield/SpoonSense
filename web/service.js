import { drinkPicks, parse, rank } from './menu.js'

const site = 'https://order.jdwetherspoon.com'
const api = 'https://ca.jdw-apps.net/api/v0.1/'
const core = new Set([
  'food',
  'breakfast',
  'children’s menu',
  'children’s breakfast',
  'small plates',
  'drinks',
  'real ales',
  'disco spoons',
  'cocktails',
  'wine',
  'spirits',
  'beer',
  'cider',
])

async function request(url, headers) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) })
  if (response.status !== 200) {
    await response.body?.cancel()
    throw Object.assign(new Error(`${new URL(url).pathname} returned ${response.status}`), {
      status: response.status,
    })
  }
  return response
}

// Mirror PubService's discovery of the ordering site's public client configuration.
async function configuration() {
  const page = await (await request(site)).text()
  const asset = page.match(/src="(\/assets\/index-[\w-]+\.js)"/)?.[1]
  if (!asset) throw Error('Missing order site bundle')
  const source = await (await request(site + asset)).text()
  const key = source.match(/VITE_API_PROXY_KEY:"([^"]+)"/)?.[1]
  if (!key) throw Error('Missing order site configuration')
  return key
}

let pendingKey
async function data(path, retry = true) {
  const key = (pendingKey ??= configuration())
  try {
    const response = await request(api + path, {
      'User-Agent': 'SpoonSense/1.0',
      Accept: 'application/json',
      Authorization: 'Bearer ' + (await key),
      'App-Version': '26.0.2',
      'Accept-Language': 'en',
      'Cache-Control': 'no-cache',
    })
    const result = (await response.json()).data
    if (result == null) throw Error('Missing data')
    return result
  } catch (error) {
    if (pendingKey === key && (error.status === 401 || !(await key.catch(() => null))))
      pendingKey = undefined
    if (retry && error.status === 401) return data(path, false)
    throw error
  }
}

export async function pubs() {
  const list = await data('venues')
  const collator = new Intl.Collator('en-GB', { numeric: true })
  return list
    .map(({ franchise, venueRef, name, address: { line1, town, postcode, location } }) => ({
      id: `${franchise}/venues/${venueRef}`,
      name,
      location,
      subtitle: [line1, town, postcode].filter((x) => x != null).join(', '),
    }))
    .sort((a, b) => collator.compare(a.name, b.name))
}

export async function board(pub, load = data) {
  const { salesAreas } = await load(pub)
  let incomplete = false
  function failed(error) {
    incomplete = true
    console.warn(error.message)
    return []
  }
  const results = []
  for (const area of salesAreas) {
    const path = `${pub}/sales-areas/${area.id}/menus`
    const ts = Math.floor(Date.now() / 1000)
    const [menus, unavailable] = await Promise.all(
      ['available', 'unavailable']
        .map(async (type) => {
          const list = await load(`${path}?type=${type}&ts=${ts}`)
          if (!Array.isArray(list)) throw Error('Invalid menu list')
          return list
        })
        .map((p) => p.catch(failed)),
    )
    const active = menus.filter((m) => !m.isHidden && m.canOrder !== false)
    const names = new Set(active.map((m) => m.name.toLowerCase()))
    const seen = new Set(active.map((m) => m.id))
    async function detail(menu, orderable) {
      const id = menu.isSpecials ? 'specials' : encodeURIComponent(menu.id)
      return parse(await load(path + '/' + id), area.name, orderable)
    }
    const requests = active.map((m) => detail(m, true))
    for (const m of [...menus.filter((m) => m.canOrder === false), ...unavailable]) {
      const name = m.name.toLowerCase()
      if (m.isHidden || !core.has(name) || names.has(name) || seen.has(m.id)) continue
      seen.add(m.id)
      requests.push(detail(m, false))
    }
    for (const items of await Promise.all(requests.map((p) => p.catch(failed)))) results.push(...items)
  }
  if (incomplete && !results.length) throw Error('Menu unavailable')
  return { servings: rank(results), drinkPicks: drinkPicks(results), incomplete }
}
