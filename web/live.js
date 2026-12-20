import assert from 'node:assert/strict'
import { pubs, board } from './service.js'

const list = await pubs()
console.log(list.length, 'pubs')
const pub = list.find((p) => p.id === 'jdw/venues/789')
assert(pub)
const result = await board(pub.id)
for (const kind of ['Food', 'Alcohol']) {
  const items = result.servings.filter((item) => item.kind === kind)
  assert(items.length)
  console.log(pub.name, kind, items.length, items[0].name)
}
assert(!result.incomplete)
