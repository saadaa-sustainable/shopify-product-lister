// Browser test, Winter Wear ?item= (Ad links). Opens the LIVE page as it is. Only the engine script is swapped, and only in this
// browser (route interception): nothing is pushed to the theme or Shopify. Every case runs in a fresh browser context (no cache).
// Usage (from web/):
//   PATCHED_JS=/path/to/patched/assets/diwali-special.js PLAYWRIGHT=/path/to/playwright/index.mjs CHROME=/path/to/chrome-headless-shell \
//     node tools/ad-links/winter-wear-item-test.mjs
// The patched file = the live file with docs/ad-links/winter-wear-item.patch applied (patch -o out.js live.js < winter-wear-item.patch).
import fs from 'node:fs'
import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright')
const PATCHED = fs.readFileSync(process.env.PATCHED_JS || (() => { throw new Error('Set PATCHED_JS to the patched diwali-special.js') })())
const BASE = 'https://saadaa.in/collections/winter-wear'
const browser = await chromium.launch({ executablePath: process.env.CHROME })
async function read(query, patched) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errors = []
  // Shopify's own suggestions script gets HTTP 429 after repeated test loads; it fails on the untouched page too, so it is not counted.
  page.on('pageerror', e => { if (!/Unexpected token '<'/.test(String(e))) errors.push(String(e).slice(0, 160)) })
  let swapped = 0
  if (patched) await page.route(/assets\/diwali-special\.js/, r => { swapped++; r.fulfill({ body: PATCHED, contentType: 'application/javascript' }) })
  await page.goto(`${BASE}?${query}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('.dws-cat .p-card', { timeout: 45000 })
  await page.waitForTimeout(4500)   // the full catalogue repaints after the first paint
  const rows = await page.evaluate(() => [...document.querySelectorAll('.dws-cat')].map(r => ({ cat: r.dataset.cat, cards: [...r.querySelectorAll('.p-card[data-dws-handle]')].map(c => c.dataset.dwsHandle) })))
  await ctx.close()
  return { rows, swapped, errors }
}
const zip = (rows) => rows.find(r => r.cat === 'zip-neck-sweatshirts')?.cards ?? []
const others = (rows) => rows.filter(r => r.cat !== 'zip-neck-sweatshirts').map(r => [r.cat, r.cards])
const results = []
const W = 'gender=women&category=zip-neck-sweatshirts&style=zip-neck-sweatshirts'
const M = 'gender=men&category=zip-neck-sweatshirts&style=zip-neck-sweatshirts'

const base = await read(`${W}&item=women-white-zip-neck-sweatshirt`, false)
results.push(['live script, item=white: the colour is not put first (today)', zip(base.rows)[0] !== 'women-white-zip-neck-sweatshirt', zip(base.rows)[0]])

const pw = await read(`${W}&item=women-white-zip-neck-sweatshirt`, true)
assert.equal(pw.swapped > 0, true, 'patched script was not loaded')
assert.equal(pw.errors.length, 0, 'page errors: ' + pw.errors.join(' | '))
results.push(['patched: white is the first card of its row', zip(pw.rows)[0] === 'women-white-zip-neck-sweatshirt', zip(pw.rows)[0]])
results.push(['patched: the row keeps all 8 colours', zip(pw.rows).length === 8, zip(pw.rows).length])
assert.deepEqual(zip(pw.rows).slice().sort(), zip(base.rows).slice().sort(), 'row lost or gained a colour')
results.push(['patched: the other rows are unchanged', JSON.stringify(others(pw.rows)) === JSON.stringify(others(base.rows))])

const noItem = await read(W, true), liveNoItem = await read(W, false)
results.push(['patched, no item: row order is the same as live', JSON.stringify(zip(noItem.rows)) === JSON.stringify(zip(liveNoItem.rows))])
const unknown = await read(`${W}&item=no-such-colour`, true)
results.push(['patched, unknown item: row order is the same as live', JSON.stringify(zip(unknown.rows)) === JSON.stringify(zip(liveNoItem.rows))])

const men = await read(`${M}&item=men-white-zip-neck-sweatshirt`, true)
results.push(['patched, men: white first in men\u2019s row', zip(men.rows)[0] === 'men-white-zip-neck-sweatshirt', zip(men.rows)[0]])

for (const [name, ok, extra] of results) console.log(ok ? 'PASS' : 'FAIL', '—', name, extra !== undefined ? `(${extra})` : '')
await browser.close()
const failed = results.filter(r => !r[1]).length
console.log(failed ? `${failed} failed` : `all ${results.length} passed`)
process.exitCode = failed ? 1 : 0
