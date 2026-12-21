import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { drinkPicks, parse, rank, meal, units } from './menu.js'
import { board } from './service.js'

// Run against the same input as the native suite, so fixture changes reach both.
const swift = readFileSync(new URL('../Tests/main.swift', import.meta.url), 'utf8')
const sample = JSON.parse(swift.split('"""')[1]).data

test('portion scores, tags and original descriptions', () => {
  const items = parse(sample, 'Bar')
  const ranked = rank([...items, ...items])
  assert.equal(items.length, 5)
  assert.equal(ranked.length, 3)
  assert.equal(ranked[0].description, 'Served with BBQ sauce.')
  assert.equal(ranked[2].description, '5% ABV')
  const blank = structuredClone(sample)
  blank.categories[0].itemGroups[0].items[0].description = ' '
  assert.equal(parse(blank, 'Bar')[0].description, '')
  assert.deepEqual(ranked[0].categories, ['Light bites', 'Chicken', 'Small plates'])
  assert.equal(ranked[0].score, 150)
  assert.equal(ranked[1].score, 120)
  assert.equal(ranked[2].amount, 2.84)
  assert.equal(items[3].amount, 1.42)
  assert.ok(Math.abs(items[2].amount - 2.84 / 3) < 0.00001)
  assert.deepEqual(ranked[2].categories, ['Ciders'])
  assert.equal(ranked[2].abv, 5)
  assert.equal(rank(items.slice(0, -1)).at(-1).portion, 'Half pint')
})

test('availability overrides price and volume', () => {
  const open = parse(sample, 'Bar')
  const closed = parse(sample, 'Bar', false)
  assert.equal(closed.length, open.length)
  assert.ok(closed.every((i) => !i.orderable))
  assert.equal(rank(closed).at(-1).portion, 'Pint')
  assert.ok(rank([...closed, ...open]).every((i) => i.orderable))
  assert.equal(rank([...closed, ...open.slice(0, -1)]).at(-1).portion, 'Half pint')
  const inactive = parse({ ...sample, name: 'Drinks', canOrder: false }, 'Bar')
  assert.ok(inactive.some((i) => i.kind === 'Alcohol' && !i.orderable))
})

test('pub drink picks compare sizes before the rankings collapse them', async () => {
  const menu = structuredClone(sample)
  const [cider] = menu.categories[1].itemGroups[0].items
  cider.options.portion.options[1].value.price.value = 1
  const bottle = structuredClone(cider)
  bottle.id = 4
  bottle.name = 'Pear cider'
  bottle.options.portion.options = [
    { label: '750ml', value: { price: { value: 5, currency: 'GBP' } } },
    { label: '1000ml', value: { price: { value: 1, currency: 'GBP' }, isOutOfStock: true } },
  ]
  menu.categories[1].itemGroups[0].items.push(bottle)
  const closedMenu = structuredClone(menu)
  closedMenu.categories[1].itemGroups[0].items[1].description = '15% ABV'

  const result = await board('pub', async (path) => {
    if (path === 'pub') return { salesAreas: [{ name: 'Bar', id: 1 }] }
    if (path.includes('type=available')) return [{ name: 'Drinks', id: 'open' }]
    if (path.includes('type=unavailable')) return [{ name: 'Cocktails', id: 'closed' }]
    return path.endsWith('/open') ? menu : closedMenu
  })

  assert.ok(!result.servings.some((serving) => serving.portion === 'Half pint'))
  assert.ok(result.drinkPicks.every(({ serving }) => serving.orderable))
  assert.deepEqual(
    result.drinkPicks.map(({ serving, criteria }) => [serving.name, serving.portion, criteria]),
    [
      ['Apple', 'Half pint', ['value']],
      ['Pear cider', '750ml', ['units']],
    ],
  )
})

test('drink picks merge the same winner and use deterministic tiebreaks', () => {
  const pint = parse(sample, 'Bar').at(-1)
  assert.deepEqual(drinkPicks(parse(sample, 'Bar')), [{ serving: pint, criteria: ['value', 'units'] }])
  const first = { ...pint, id: 'a', source: 'A', amount: 4, price: 2, score: 2 }
  const rivals = [
    { ...first, id: 'b' },
    { ...first, source: 'B' },
    { ...first, price: 3, score: 4 / 3 },
    { ...first, amount: 2, price: 1 },
  ]
  assert.deepEqual(drinkPicks([...rivals, first]), [{ serving: first, criteria: ['value', 'units'] }])
  assert.deepEqual(drinkPicks(parse(sample, 'Bar').filter((item) => item.kind === 'Food')), [])
})

test('mixed breakfast sections and cheap meals', () => {
  for (const extra of [
    'Maple-flavour syrup',
    'Hollandaise sauce',
    'Grated cheese',
    '1 fried egg',
    'Single egg',
    'Hash brown',
    'Chips',
    'Onion rings',
    'Burger sauce',
    'Breakfast extras',
  ]) {
    assert.ok(!meal(extra, 'Breakfast', ''))
  }
  for (const dish of [
    'Sausage butty',
    'Bacon butty',
    'Eggs Benedict',
    'Traditional breakfast',
    'Jacket potato with cheese',
    'Fish & chips',
    'Chicken burger with chips',
  ]) {
    assert.ok(meal(dish, 'Breakfast', ''))
  }
  for (const section of ['Sides', 'Desserts', 'Snacks', 'Sauces', 'Breakfast extras']) {
    assert.ok(!meal('Chocolate pancakes', section, ''))
  }
  assert.ok(!meal('Breakfast burger', 'Breakfast', 'Add-ons'))
  const cheap = structuredClone(sample)
  const product = cheap.categories[0].itemGroups[0].items[0]
  product.name = 'Egg butty'
  product.options.portion.options[0].value.price.value = 0.4
  assert.equal(rank(parse(cheap, 'Bar'))[0].price, 0.4)
})

test('explicit units, measures and default volume', () => {
  assert.equal(units('250ml', '', 12, false), 3)
  assert.equal(units('double', '1.2 units', 40, false), 2.4)
  assert.equal(units('2 units', '', 40, false), 2)
  assert.equal(units('bottle', '500ml', 5, true), 2.5)
})

test('menu schedule, duplicates, specials, partial failures and closed listings', async () => {
  const calls = []
  const closed = { name: 'Breakfast', id: '2', canOrder: false }
  const result = await board('pub', async (path) => {
    calls.push(path)
    if (path === 'pub') return { salesAreas: [{ name: 'Bar', id: 1 }] }
    if (path.includes('type=available')) return [{ name: 'Drinks', id: '1', isSpecials: true }, closed]
    if (path.includes('type=unavailable'))
      return [closed, { name: 'Drinks', id: '3' }, { name: 'Other', id: '4' }]
    if (path.endsWith('/2')) return sample
    throw Error('Simulated missing menu')
  })
  assert.equal(calls.length, 5)
  assert.equal(calls[1].split('ts=')[1], calls[2].split('ts=')[1])
  assert.ok(calls[3].endsWith('/specials'))
  assert.ok(result.incomplete)
  assert.equal(result.servings.length, 3)
  assert.ok(result.servings.every((i) => !i.orderable))
  assert.deepEqual(result.drinkPicks, [
    { serving: result.servings.find((item) => item.kind === 'Alcohol'), criteria: ['value', 'units'] },
  ])
})
