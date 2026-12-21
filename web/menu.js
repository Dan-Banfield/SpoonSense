const meals = new Set([
  'breakfast',
  'brunch',
  'butty',
  'butties',
  'benedict',
  'benedicts',
  'florentine',
  'royale',
  'pancakes',
  'porridge',
  'omelette',
  'sandwich',
  'wrap',
  'panini',
  'bagel',
  'toastie',
  'bap',
  'burrito',
  'quesadilla',
  'burger',
  'cheeseburger',
  'beefburger',
  'chickenburger',
  'pizza',
  'calzone',
  'curry',
  'korma',
  'jalfrezi',
  'madras',
  'vindaloo',
  'biryani',
  'lasagne',
  'lasagna',
  'pasta',
  'alfredo',
  'carbonara',
  'bolognese',
  'ramen',
  'noodles',
  'risotto',
  'steak',
  'gammon',
  'pie',
  'scampi',
])

const normalize = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

export function meal(name, section, group) {
  for (const heading of [section, group].map(normalize)) {
    if (
      /\b(extras?|add ons?|addons?|toppings?|condiments?|sauces?|dips?|snacks?|crisps?|desserts?|puddings?|sweets?)\b/.test(
        heading,
      ) ||
      /^(side|sides|side orders|side dishes|on the side)$/.test(heading)
    )
      return false
  }
  const dish = normalize(name.replaceAll('&', ' and '))
  if (
    /^(add|extra|additional|portion of|side of)\s/.test(dish) ||
    /\b(syrup|sauce|dip|dressing|topping|mayo|mayonnaise|ice cream|cake)$/.test(dish) ||
    /^(breakfast |burger |pizza |steak )?(chips|fries|onion rings|hash browns?|beans|toast|mushrooms?|cheese|patty|egg|fried egg|sausage|bacon|toppings?|extras?)$/.test(
      dish,
    )
  )
    return false
  return (
    dish.split(' ').some((word) => meals.has(word)) ||
    /\b(jacket potato|baked potato|eggs? on toast|beans on toast|mac and cheese|tikka masala|chilli con carne)\b/.test(
      dish,
    ) ||
    /\b(mixed grill|roast dinner|fish and chips|chicken strips and chips|chicken and chips|chicken melt|chicken salad|caesar salad)\b/.test(
      dish,
    )
  )
}

const food = [
  ['Light bites', /small plate|light bite|small meal|lighter|snack|side|crisp|small bite/i],
  ['Desserts', /dessert|pudding|sweet/i],
  ['Breakfast', /breakfast/i],
  ['Burgers', /burger/i],
  ['Pizza', /pizza/i],
  ['Chicken', /chicken/i],
]
const drinks = [
  ['Ciders', /cider/i],
  ['Beers', /beer|lager|stout|ale|craft/i],
  ['Cocktails', /cocktail|spritz/i],
  ['Wine', /wine|prosecco/i],
  ['Spirits', /spirit|vodka|gin|rum|whisk|tequila|liqueur|brandy|shots/i],
]

function categories(alcohol, section, name) {
  const tag = (alcohol ? drinks : food).find(([, pattern]) => pattern.test(section))?.[0]
  const tags = new Set(tag ? [tag] : [])
  if (!alcohol && /chicken/i.test(name)) tags.add('Chicken')
  if (section.trim() && (!alcohol || !tag || tag === 'Spirits')) tags.add(section.trim())
  return [...tags]
}

function number(text, pattern) {
  const match = text.match(pattern)
  return match ? Number(match[1].replaceAll(',', '')) : undefined
}

export function units(size, description, abv, primary) {
  const pattern = /(\d+(?:\.\d+)?)\s*units?\b/i
  const explicit = number(size, pattern)
  if (explicit != null) return explicit
  const stated = number(description, pattern)
  if (size === 'single') return stated
  if (size === 'double') return stated * 2
  if (abv > 0 && abv <= 100) {
    if (size === 'two thirds pint') return (abv * 568 * 2) / 3000
    if (size === 'third pint') return (abv * 568) / 3000
    if (size === 'half' || size === 'half pint') return (abv * 284) / 1000
    if (size === 'pint' || size === 'pint glass') return (abv * 568) / 1000
    const ml = /^\d/.test(size) ? number(size, /(\d+)\s*ml/) : undefined
    if (ml != null) return (ml * abv) / 1000
    if (primary && stated == null) return (number(description, /(\d+)\s*ml/i) * abv) / 1000
  }
  return primary ? stated : undefined
}

function portions(item, group, section, menu, area, orderable) {
  const { name, id } = item
  const choices = item.options?.portion?.options
  if (
    item.itemType !== 'product' ||
    item.isOutOfStock ||
    item.showPrice === false ||
    typeof id !== 'number' ||
    typeof name !== 'string' ||
    !Array.isArray(choices)
  )
    return []
  const description = item.description?.trim() ?? ''
  const abv = number(description, /(\d+(?:\.\d+)?)\s*%\s*abv/i)
  const alcohol = item.ageRestriction === 18 || abv != null || / units/i.test(description)
  if (/includes a drink|alcohol free|0% cocktail/i.test(section)) return []
  if (
    !alcohol &&
    !/snack|crisp/i.test(section) &&
    (/drink|real ale|coffee|cocktail|disco/i.test(menu) ||
      /soft drink|hot drink|juice|coffee|charity|donation/i.test(section))
  )
    return []
  const base = {
    name,
    description,
    abv,
    orderable,
    kind: alcohol ? 'Alcohol' : 'Food',
    eligible: alcohol || meal(name, section, group),
    categories: categories(alcohol, section, name),
    source: [area, menu, section].join(' · '),
  }
  const results = []
  for (const choice of choices) {
    const value = choice.value
    if (!value || value.hidden || value.isOutOfStock) continue
    const { value: price, currency } = value.price ?? {}
    if (!Number.isFinite(price) || price <= 0 || typeof currency !== 'string') continue
    const portion = choice.label ?? value.name ?? 'Standard'
    const size = portion.toLowerCase()
    const primary = choices.length === 1 || choice.isDefault || value.isDefault
    const amount = alcohol
      ? units(size, description, abv, primary)
      : (value.calories ?? number(size, /([\d,]+)\s*kcal/) ?? (primary ? item.calories : undefined))
    if (Number.isFinite(amount) && amount > 0) {
      results.push({
        ...base,
        id: id + '-' + size,
        portion,
        price,
        currency,
        amount,
        score: amount / price,
      })
    }
  }
  return results
}

export function parse(menu, area, orderable = true) {
  if (!Array.isArray(menu.categories)) throw Error('Invalid menu')
  const items = []
  for (const section of menu.categories) {
    if (section.hidden || typeof section.name !== 'string') continue
    for (const group of section.itemGroups ?? []) {
      for (const item of group.items ?? []) {
        items.push(
          ...portions(
            item,
            group.name ?? '',
            section.name,
            menu.name ?? '',
            area,
            orderable && menu.canOrder !== false,
          ),
        )
      }
    }
  }
  return items
}

export function drinkPicks(items) {
  const drinks = items.filter((item) => item.kind === 'Alcohol')
  const orderable = drinks.filter((item) => item.orderable)
  const byListing = (a, b) => a.id.localeCompare(b.id) || a.source.localeCompare(b.source)
  const byUnits = (a, b) => b.amount - a.amount || a.price - b.price || byListing(a, b)
  const byValue = (a, b) => b.score - a.score || byUnits(a, b)
  let bestValue
  let mostUnits
  for (const item of orderable.length ? orderable : drinks) {
    if (!bestValue || byValue(item, bestValue) < 0) bestValue = item
    if (!mostUnits || byUnits(item, mostUnits) < 0) mostUnits = item
  }
  if (!bestValue) return []
  if (bestValue === mostUnits) return [{ serving: bestValue, criteria: ['value', 'units'] }]
  return [
    { serving: bestValue, criteria: ['value'] },
    { serving: mostUnits, criteria: ['units'] },
  ]
}

export function rank(items) {
  const best = new Map()
  for (const item of items) {
    if (!item.eligible) continue
    const drink = item.kind === 'Alcohol'
    const key = drink ? 'drink-' + item.name.trim().toLowerCase() : item.id
    const old = best.get(key)
    if (!old) {
      best.set(key, item)
      continue
    }
    // Prefer availability, then the largest drink, then the cheaper listing.
    let winner
    if (old.orderable !== item.orderable) winner = old.orderable ? old : item
    else if (drink && old.amount !== item.amount) winner = old.amount > item.amount ? old : item
    else if (old.price !== item.price) winner = old.price < item.price ? old : item
    else winner = old.source <= item.source ? old : item
    if (drink || old.price === item.price) {
      winner = { ...winner, categories: [...new Set([...old.categories, ...item.categories])] }
    }
    best.set(key, winner)
  }
  return [...best.values()].sort(
    (a, b) => b.score - a.score || a.price - b.price || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
}
