import { NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'

export const runtime = 'nodejs'

/**
 * Which theme surfaces honour the pre-launch metafields.
 *
 * The list of surfaces is maintained here (it only changes when a new card renderer is built),
 * but the LIVE status is read from the published theme on every request — a file that loses the
 * override, or a local patch that was never pushed, shows up as "missing" instead of silently
 * lying. That gap is exactly what hid ₹1,199 behind ₹999 on the Shop All pages on 29 Aug.
 */
interface Surface {
  file: string
  label: string
  kind: 'section' | 'snippet'
  templates: string[]
}

const SURFACES: Surface[] = [
  // ── PDP + shared card renderers ───────────────────────────────────────────────
  { file: 'snippets/product-info.liquid', label: 'PDP main price', kind: 'snippet', templates: ['every product template'] },
  { file: 'snippets/product-card.liquid', label: 'Product card (site-wide grids)', kind: 'snippet', templates: ['every collection grid'] },
  { file: 'snippets/price-list.liquid', label: 'Price list', kind: 'snippet', templates: ['PDP, quick buy, cards'] },
  { file: 'snippets/price-mapper.liquid', label: 'Price mapper', kind: 'snippet', templates: ['shared price helper'] },
  { file: 'snippets/product-badges.liquid', label: 'Discount badge', kind: 'snippet', templates: ['cards + PDP'] },
  { file: 'snippets/product-quick-buy.liquid', label: 'Quick buy drawer', kind: 'snippet', templates: ['every collection grid'] },
  { file: 'snippets/pdp-rail-card.liquid', label: 'PDP rail card (More Colors, Similar style)', kind: 'snippet', templates: ['PDP rails'] },
  { file: 'snippets/sidecart-strickthrough-price.liquid', label: 'Side cart price', kind: 'snippet', templates: ['GoKwik cart drawer'] },
  { file: 'snippets/countdown-timer-product-block.liquid', label: 'Countdown product block', kind: 'snippet', templates: ['launch PDPs'] },

  // ── Storefront-API card engines ───────────────────────────────────────────────
  { file: 'sections/shop-all-women-v2.liquid', label: 'Shop All Women engine', kind: 'section', templates: ['shop-all-women-v2', 'shop-all-women-v3', 'shop-all-women-topwear', 'shop-all-women-bottomwear'] },
  { file: 'sections/shop-all-men-v2.liquid', label: 'Shop All Men engine', kind: 'section', templates: ['shop-all-men-v2', 'shop-all-men-v3', 'shop-all-men-topwear', 'shop-all-men-bottomwear'] },
  { file: 'sections/shop-all-women.liquid', label: 'Shop All Women (v1)', kind: 'section', templates: ['shop-all-women-wears', 'weekend-treat-5'] },
  { file: 'sections/shop-all-men.liquid', label: 'Shop All Men (v1)', kind: 'section', templates: ['shop-all-men-wears'] },
  { file: 'sections/shop-all-women-offer.liquid', label: 'Shop All Women offer', kind: 'section', templates: ['weekend-treat-5'] },
  { file: 'sections/shop-all-campaign1.liquid', label: 'Campaign 1', kind: 'section', templates: ['shop-all-campaign1'] },
  { file: 'sections/shop-all-campaign2.liquid', label: 'Campaign 2', kind: 'section', templates: ['shop-all-campaign2'] },
  { file: 'sections/shop-all-campaign3.liquid', label: 'Campaign 3', kind: 'section', templates: ['women-shop-all-tops', 'shop-all-shirts', 'shop-all-campaign4', 'men-knit-wears', 'shop-all-kurta', 'knit-wear-collection page'] },
  { file: 'sections/behtar-cotton-women.liquid', label: 'Behtar Cotton (women/men)', kind: 'section', templates: ['behtar-cotton-women', 'behtar-cotton-men', 'buy-3-get-1-free-2…5'] },
  { file: 'snippets/behtar-cotton-launch-js.liquid', label: 'Behtar Cotton launch engine', kind: 'snippet', templates: ['behtar-cotton-2', 'behtar-cotton-3'] },
  { file: 'sections/gap-twill-launch.liquid', label: 'Gap Twill launch', kind: 'section', templates: ['gap-twill', 'gap-twill2'] },
  { file: 'sections/new-collection-page.liquid', label: 'New collection template', kind: 'section', templates: ['new-collection-template (18 collections)'] },
  { file: 'sections/saadaa-top-rated.liquid', label: 'Most Loved / Top Rated', kind: 'section', templates: ['product.pre-launch'] },
  { file: 'sections/weekend-treat-3.liquid', label: 'Weekend Treat', kind: 'section', templates: ['weekend-treat-3', 'weekend-treat-4', 'behtar-cotton-women', 'behtar-cotton-men'] },
  { file: 'sections/men-knitwears-tab.liquid', label: 'Knitwear tabs', kind: 'section', templates: ['men-knitwears-campaign1', 'women-knitwear-campaign', 'behtar-cotton-women', 'behtar-cotton-men'] },
  { file: 'sections/linen-collection-v2.liquid', label: 'Linen collection v2', kind: 'section', templates: ['men-flowy-linen-v2', 'pure-linen-v2'] },
  { file: 'sections/independence-special.liquid', label: 'Independence special', kind: 'section', templates: ['independence-special'] },
  { file: 'sections/goodbye-edition-campaign3.liquid', label: 'Goodbye edition', kind: 'section', templates: ['goodbye-edition-campaign3'] },
  { file: 'snippets/shop-by-collection-js.liquid', label: 'Shop By fabric/fit/colour', kind: 'snippet', templates: ['shop-by-collection'] },
]

const MARKER = 'prelaunch_price'

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const client = clientFromEnv()
  const theme = await client.graphql<{ themes: { nodes: { id: string; name: string }[] } }>(
    `{ themes(first: 1, roles: MAIN) { nodes { id name } } }`)
  const themeId = theme.themes.nodes[0]?.id
  const themeName = theme.themes.nodes[0]?.name ?? ''
  if (!themeId) return NextResponse.json({ error: 'No published theme found' }, { status: 502 })

  // Theme file bodies come back one chunk at a time; 8 keeps each response comfortably small.
  const bodies = new Map<string, string>()
  for (let i = 0; i < SURFACES.length; i += 8) {
    const names = SURFACES.slice(i, i + 8).map(s => s.file)
    const d = await client.graphql<{ theme: { files: { nodes: { filename: string; body: { content?: string } }[] } } }>(
      `query($id: ID!, $names: [String!]!) {
         theme(id: $id) {
           files(filenames: $names, first: 20) {
             nodes { filename body { ... on OnlineStoreThemeFileBodyText { content } } }
           }
         }
       }`, { id: themeId, names })
    for (const n of d.theme.files.nodes) bodies.set(n.filename, n.body?.content ?? '')
  }

  const surfaces = SURFACES.map(s => {
    const body = bodies.get(s.file)
    return {
      ...s,
      // missing from the theme entirely vs. present but without the override — different problems
      status: body === undefined ? 'absent' : body.includes(MARKER) ? 'live' : 'missing',
    }
  })

  return NextResponse.json({
    theme: themeName,
    checkedAt: new Date().toISOString(),
    liveCount: surfaces.filter(s => s.status === 'live').length,
    total: surfaces.length,
    surfaces,
  })
}
