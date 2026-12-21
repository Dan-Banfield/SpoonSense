const $ = (selector, root = document) => root.querySelector(selector)
const main = $('main')
const sheet = $('dialog')
const change = $('#change')
const icon = (id) => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>'
const escape = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const spinner = (text) => '<div class="loading" role="status"><i></i>' + text + '</div>'
let sortOrder
let pubs, pub, board, kind, category, updated, controller

async function get(path, signal) {
  const response = await fetch('/api/' + path, { signal })
  if (!response.ok) throw Error('Request failed')
  return response.json()
}

async function start() {
  main.innerHTML = spinner('Finding pubs…')
  try {
    pubs = await get('pubs')
    if (!pubs.length) throw Error('Empty list')
  } catch {
    main.innerHTML = '<div class="empty"><h2>Pubs didn’t load</h2><button>Try again</button></div>'
    $('button', main).onclick = start
    return
  }
  let saved
  try {
    saved = localStorage.getItem('pub')
  } catch {}
  const previous = pubs.find((p) => p.id === saved)
  if (previous) select(previous)
  else picker(main)
}

function distance(a, b) {
  const rad = Math.PI / 180
  const h =
    Math.sin(((a.latitude - b.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((a.longitude - b.longitude) * rad) / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(h))
}
function road(metres) {
  return metres < 160.934
    ? Math.round(metres / 0.9144) + ' yd'
    : (metres / 1609.344).toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' mi'
}
const normalize = (text) =>
  text
    .normalize('NFD')
    .replace(/[\p{M}\s]/gu, '')
    .toLowerCase()

function picker(root) {
  root.replaceChildren($('#picker').content.cloneNode(true))
  const done = $('.done', root)
  done.hidden = !pub
  done.onclick = () => sheet.close()
  const search = $('input', root)
  const near = $('.near', root)
  const status = $('p', root)
  const list = $('.pubs', root)
  const rows = pubs.map((p) => ({ p, key: normalize(p.name + p.subtitle), metres: Infinity }))
  let matches
  function filter() {
    const query = normalize(search.value)
    matches = rows.filter((row) => row.key.includes(query))
    list.innerHTML =
      matches
        .map(
          ({ p, metres }, index) =>
            '<button data-index="' +
            index +
            '"><span>' +
            escape(p.name) +
            '<small>' +
            escape(p.subtitle) +
            '</small></span>' +
            (isFinite(metres) ? '<b>' + road(metres) + '</b>' : '') +
            (p === pub ? '✓' : '') +
            '</button>',
        )
        .join('') || '<p>No matches. Try a town or postcode.</p>'
    list.parentElement.scrollTop = 0
  }
  list.onclick = (e) => {
    const button = e.target.closest('button')
    if (button) select(matches[button.dataset.index].p)
  }
  search.oninput = filter
  near.onclick = () => {
    search.value = ''
    filter()
    status.textContent = ''
    near.disabled = true
    function fail(error) {
      near.disabled = false
      status.textContent =
        error?.code === 1 || !navigator.geolocation
          ? 'Location is off. Search below or allow access in Settings.'
          : 'Couldn’t get a location. Try again or search below.'
    }
    if (!navigator.geolocation) return fail()
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        near.disabled = false
        if (!near.isConnected) return
        for (const row of rows) if (row.p.location) row.metres = distance(coords, row.p.location)
        rows.sort((a, b) => a.metres - b.metres)
        if (isFinite(rows[0].metres)) $('h2', root).textContent = 'Nearest first'
        filter()
      },
      fail,
      { timeout: 15000 },
    )
  }
  filter()
}

change.onclick = () => {
  sheet.className = 'switch'
  picker(sheet)
  $('h1', sheet).id = 'sheet-title'
  sheet.showModal()
}

function select(next) {
  sheet.close()
  if (pub === next) return
  failed = false
  controller?.abort()
  controller = null
  sortOrder = 'value'
  pub = next
  try {
    localStorage.setItem('pub', pub.id)
  } catch {}
  change.hidden = false
  board = null
  updated = 0
  main.replaceChildren($('#rankings').content.cloneNode(true))
  $('#pub').textContent = pub.name
  $('#pub').onclick = change.onclick
  $('#drink-picks').onclick = showDrinkPicks
  for (const name of ['Food', 'Alcohol']) {
    const button = document.createElement('button')
    button.innerHTML = icon(name) + name
    button.onclick = () => tab(name)
    $('nav').append(button)
  }
  pullToRefresh($('#results'))
  tab('Food')
  reload()
}

function tab(name) {
  kind = name
  category = 'All'
  document.body.classList.toggle('alcohol', kind === 'Alcohol')
  for (const button of $('nav').children)
    button.setAttribute('aria-pressed', button.textContent === kind)
  $('#drink-picks').hidden = kind !== 'Alcohol'
  $('#categories').scrollLeft = 0
  if (board || controller || failed) draw()
}

let failed
async function reload() {
  if (controller) return
  const request = (controller = new AbortController())
  const results = $('#results')
  results.setAttribute('aria-busy', 'true')
  failed = false
  if (!board) draw()
  try {
    const next = await get('board/' + pub.id, request.signal)
    if (request.signal.aborted) return
    board = next
    updated = Date.now()
  } catch {
    if (request.signal.aborted) return
    failed = true
  }
  controller = null
  results.removeAttribute('aria-busy')
  draw()
  if (sheet.open && sheet.classList.contains('drink-picks')) drawDrinkPicks()
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && pub && Date.now() - updated > 300000) reload()
})

function pullToRefresh(list) {
  let start
  list.ontouchstart = (e) => {
    start = list.scrollTop <= 0 ? e.touches[0].clientY : null
  }
  list.ontouchmove = (e) => {
    if (list.scrollTop > 0) start = null
    list.classList.toggle('pull', start != null && e.touches[0].clientY - start > 65)
  }
  list.ontouchcancel = () => list.classList.remove('pull')
  list.ontouchend = () => {
    if (list.classList.contains('pull')) {
      list.classList.remove('pull')
      reload()
    }
  }
}

const totalFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })
const scores = [0, 2].map(
  (digits) =>
    new Intl.NumberFormat('en-GB', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      roundingMode: 'halfEven',
    }),
)
const money = new Map()
function format(item) {
  const food = item.kind === 'Food'
  const measure = food ? 'kcal' : 'units'
  const currency = item.currency
  if (!money.has(currency))
    money.set(currency, new Intl.NumberFormat('en-GB', { style: 'currency', currency }))
  const label = escape(item.portion) + (item.orderable ? '' : ' · Off hours')
  const abv = item.abv == null ? '' : item.abv.toLocaleString('en-GB') + '% ABV'
  return {
    name: escape(item.name),
    cost: money.get(currency).format(item.price),
    label,
    abv,
    summary: label + (abv ? ' · ' + abv : ''),
    total: totalFormat.format(item.amount) + ' ' + measure,
    ratio: scores[food ? 0 : 1].format(item.score),
    metric: measure + ' / ' + (currency === 'GBP' ? '£' : '€'),
  }
}

function winner({ name, cost, summary, total, ratio, metric }, priceLabel) {
  return `<button class="winner" data-index="0">
    <span class="best">${priceLabel ? priceLabel.toUpperCase() : icon('crown') + 'BEST VALUE'}<strong>${cost}</strong></span>
    <span class="title">${name}</span>
    <span class="summary">${summary} · ${total}</span>
    <span class="perforation"></span>
    <span class="score"><b>${ratio}</b>${metric}<span aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 18 18 6M7 6h11v11"/></svg></span></span>
  </button>`
}
function runner(item, index, byPrice) {
  const { name, summary, cost, ratio, metric } = format(item)
  const secondary = byPrice ? ratio + ' ' + metric : cost
  return `<button class="runner" data-index="${index + 1}"><span>${name}<small>${summary} · ${secondary}</small></span><b>${byPrice ? cost : ratio}</b></button>`
}

function draw() {
  const items = board?.servings.filter((s) => s.kind === kind) ?? []
  $('#drink-picks').disabled = !board && !failed
  const categories = [
    'All',
    ...[...new Set(items.flatMap((s) => s.categories))].filter((c) => c !== 'All').sort(),
  ]
  if (!categories.includes(category)) category = 'All'
  const bar = $('#categories')
  bar.onwheel = (event) => {
    if (event.deltaX || event.ctrlKey || bar.scrollWidth <= bar.clientWidth) return
    event.preventDefault()
    bar.scrollLeft += event.deltaY
  }
  bar.hidden = categories.length === 1
  if (!bar.hidden) {
    const left = bar.scrollLeft
    bar.replaceChildren(
      ...categories.map((c) => {
        const button = document.createElement('button')
        button.textContent = c
        button.setAttribute('aria-pressed', c === category)
        button.onclick = () => {
          category = c
          for (const child of bar.children) child.setAttribute('aria-pressed', child === button)
          render()
        }
        return button
      }),
    )
    bar.scrollLeft = left
  }
  const value = $('#value')
  const price = $('#price')
  $('.sort').hidden = !items.length
  value.onclick = () => {
    sortOrder = 'value'
    render()
  }
  price.onclick = () => {
    sortOrder = sortOrder === 'lowest' ? 'highest' : 'lowest'
    render()
  }
  function render() {
    const byPrice = sortOrder !== 'value'
    const descending = sortOrder === 'highest'
    const priceLabel = byPrice ? sortOrder + ' price' : ''
    value.setAttribute('aria-pressed', !byPrice)
    price.setAttribute('aria-pressed', byPrice)
    price.textContent = byPrice ? (descending ? 'Highest price' : 'Lowest price') : 'Price'
    const visible = items.filter((s) => category === 'All' || s.categories.includes(category))
    if (byPrice) visible.sort((a, b) => descending ? b.price - a.price : a.price - b.price)
    const list = $('#results')
    let html = ''
    if (failed || board?.incomplete) {
      html +=
        '<div class="warning">' +
        (failed ? 'Couldn’t update the menu.' : 'Some menus didn’t load. Rankings may be incomplete.') +
        '<button id="retry">Retry</button></div>'
    }
    if (visible.some((item) => !item.orderable))
      html += '<p class="notice">Off hours means the menu is unavailable now. Prices may change.</p>'
    if (visible.length) {
      const top = format(visible[0])
      html += winner(top, priceLabel)
      if (visible.length > 1) {
        html += byPrice
          ? '<h2>Other servings<small>Price</small></h2>'
          : '<h2>The runners-up<small>' + top.metric + '</small></h2>'
        html += visible.slice(1).map((item, index) => runner(item, index, byPrice)).join('')
      }
      html +=
        '<footer>Ranked by ' +
        (priceLabel || top.metric) +
        ' for individually priced servings. Items without enough information are skipped.</footer>'
    } else if (controller) html += spinner('Reading the menu…')
    else if (!failed)
      html += `<div class="empty"><h2>No ranked ${kind.toLowerCase()} yet</h2>
      This pub may be outside serving hours or missing prices and ${kind === 'Food' ? 'kcal' : 'units'}. Pull down to refresh.
      <button id="retry">Refresh</button></div>`
    list.innerHTML = html
    list.scrollTop = 0
    list.onclick = (e) => {
      const button = e.target.closest('button')
      if (!button) return
      if (button.id === 'retry') reload()
      else detail(visible[button.dataset.index])
    }
  }
  render()
}

function openDetail(title, content, className = 'detail') {
  sheet.className = className
  sheet.innerHTML = `<button class="handle" aria-label="Close" autofocus></button>
    <h1 id="sheet-title">${title}</h1>${content}`
  $('.handle').onclick = () => sheet.close()
  sheet.showModal()
  sheet.scrollTop = 0
}

function detail(item) {
  const { name, label, total, cost, ratio, metric, abv } = format(item)
  openDetail(name, `<strong>${label}</strong><div class="source">${escape(item.source)}</div>
    <hr><h2>${total} ÷ ${cost} = ${ratio} ${metric}</h2>
    ${abv ? '<div>' + abv + '</div>' : ''}<p>${escape(item.description)}</p>`)
}

function showDrinkPicks() {
  openDetail('Best way to get pissed', '<div class="pick-list" aria-live="polite"></div>', 'detail drink-picks')
  drawDrinkPicks()
}

const pickLabels = { value: 'Best value', units: 'Most units in one serving' }
function drawDrinkPicks() {
  const list = $('.pick-list', sheet)
  if (!board) {
    list.innerHTML = '<p>Couldn’t load this pub’s menu. Close this and try again.</p>'
    return
  }
  const warning = failed
    ? '<p>Couldn’t refresh the menu. These results use the last loaded menu.</p>'
    : board.incomplete
      ? '<p>Some menus didn’t load. These results may be incomplete.</p>'
      : ''
  const picks = board.drinkPicks ?? []
  const offHours = picks[0]?.serving.orderable === false
    ? '<p><strong>Off hours.</strong> These drinks are currently unavailable to order. Prices may change.</p>'
    : ''
  const cards = picks.map(({ serving, criteria }) => {
    const { name, cost, summary, total, ratio, metric } = format(serving)
    const labels = criteria.map((key) => pickLabels[key]).join(' · ')
    return `<article>
      <div class="pick-criteria">${labels}</div>
      <h2>${name}</h2>
      <p>${summary} · ${cost}</p>
      <p><strong>${total}</strong> · ${ratio} ${metric}</p>
    </article>`
  })
  list.innerHTML = warning + offHours + (cards.join('') || '<p>No drinks with a price and alcohol units found at this pub.</p>')
}

sheet.onclick = (e) => {
  const rect = sheet.getBoundingClientRect()
  if (
    e.target === sheet &&
    (e.clientY < rect.top || e.clientY > rect.bottom || e.clientX < rect.left || e.clientX > rect.right)
  )
    sheet.close()
}
let drag
sheet.ontouchstart = (e) => {
  drag = sheet.scrollTop <= 0 && !e.target.closest('.list') ? e.touches[0].clientY : null
}
sheet.ontouchend = (e) => {
  if (drag == null) return
  const dy = e.changedTouches[0].clientY - drag
  if (dy > 65 && sheet.matches('.large')) sheet.classList.remove('large')
  else if (dy > 65) sheet.close()
  if (dy < -55 && sheet.matches('.detail')) sheet.classList.add('large')
}
start()
