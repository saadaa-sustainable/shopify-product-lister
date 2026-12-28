import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { requireUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

const NAMESPACE = 'custom'
const KEY = 'pdp_category'

// Titles the theme's own list already treats as category collections (sections/faq.liquid +
// main-product.liquid). They render as ON so the tool mirrors what the storefront actually does.
const LEGACY_TITLES = new Set(["Women Airy Linen Short Kurtas", "Women Airy Linen Long Kurtas", "Women Airy Linen Shirts", "Women Everyday Cotton Top", "Women 4-Way Scretchable Pants", "Women Everyday Cotton Pants", "Women Formal Pants", "Women Airy Linen Shorts", "Women V-Neck Sleeveless Tops", "Women Wide Leg Pants", "Women Airy Linen Pants", "Women Viscose Pleated Tops", "Women Airy Linen Straight Pants", "Women Viscose Palazzo Pants", "Women Airy Linen Wide Leg Pants", "Women Airy Linen Flared Dress", "Women Straight Fit Formal Pants", "Women Pure Linen Notch Collar Shirts", "Women Pure Linen Shirts", "Women Cotton Camisole Top", "Women Airy Linen Mid Thigh Length Kurta", "Women Airy Linen Split Neck Short Kurta", "Women Cotton Straight Pants", "Women Cotton Regular Pants", "Women Linen Blend Knot Blouse", "Women Linen Blend Pleated Tops", "Women Linen Blend Wide Leg Pants", "Women Linen Blend Waist Coat", "Women Better Cotton Peplum Top", "Women Better Cotton Sleeveless Shirt", "Women Flowy Camisole Top", "Women Flowy Pleated Kurta", "Women Flowy Straight Long Kurta", "Women Round Neck T-shirts", "Women V-neck T-shirts", "Women Flowy Linen A-Line Long Kurta", "Women Flowy Linen Wide Leg Pant", "Women Flowy Linen Crop Top", "Women Flowy Linen Shorts", "Women Better Cotton Flared Dress", "Women Better Cotton Tier Dress", "Women Better Cotton Crop Shirt", "Women Pure Linen Halter Neck Top", "Women Pure Linen Collared Shirt Top", "Women Wide Leg Trouser", "Women Airy Linen Waist Coat", "Men Formal Shirts", "Men Airy Linen Short Kurtas", "MEN AIRY-LINEN SHORT KURTAS", "Men Airy Linen Long Kurtas", "Men 100% Linen Full Sleeve Shirts", "Men 100% Linen Half Sleeve Shirts", "Men Cotton Pants", "Men Pure Linen Short Sleeve Shirts", "Men Pure Linen Full Sleeve Shirts", "Men Linen Blend Short Sleeve Shirts", "Men Linen Blend Mandarin Collar Shirts", "Men Flat Knit Polo", "Men Flat Knit Round Neck T-shirt", "Men Linen Blend Straight Pants", "Men Better Cotton Full Sleeve Shirt", "Men Better Cotton Short Sleeve Shirt", "Men Round Neck T-shirts", "Men Polo T-shirts", "Men Flowy Linen Half Sleeve Kurta", "Men Flowy Linen Cuban Collar Shirt", "Men Cotton Chinos", "Men 5 Pocket Classic pants", "Men Tailored Cotton Shorts", "Men Flowy Linen Long Kurta", "Men Airy Linen Nehru Jacket", "TOTE BAGS", "AIRY-LINEN LONG KURTAS VWO", "Co-ords", "bundles", "Build Your Own Bundle", "PALAZZO PANTS", "Airy Linen Wide Leg Pant", "V-Neck Sleeveless Top", "Women Plus Size Cotton Pant", "Women Plus Size Wide Leg Pant", "Women Plus Size Formal Pant", "Women Plus Size Sleeveless Top", "Women Plus Size Pleated Top", "Women Plus Size Viscose Palazzo Pant", "Women Plus Size Airy-Linen Shirt", "Women Plus Size Airy Linen Short Kurta", "Women Plus Size Straight Fit Formal Pants", "Men Plus Size Formal Shirts", "Unisex Zip Neck Sweatshirts", "Unisex Round Neck Sweatshirts", "Unisex Pullover Fleece Hoodies", "Unisex oversized T-shirts"].map(t => t.toLowerCase()))

const GENDER = /^(men|women|unisex)\b/i

interface CollectionRow {
  id: string
  title: string
  handle: string
  productsCount: number
  isCategory: boolean
  legacy: boolean
}

// GET — every collection with its PDP-category flag.
// ?sample=<collection gid> instead returns that collection's best-selling product (title + photo),
// which the page hero uses to show what the breadcrumb looks like on a real product page.
export async function GET(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const client = clientFromEnv()
    const sample = req.nextUrl.searchParams.get('sample')
    if (sample) {
      if (!/^gid:\/\/shopify\/Collection\/\d+$/.test(sample)) return NextResponse.json({ error: 'Bad collection id' }, { status: 400 })
      const d = await client.graphql<{ collection: { products: { nodes: { title: string; featuredImage: { url: string } | null }[] } } | null }>(
        `query($id: ID!) { collection(id: $id) { products(first: 1, sortKey: BEST_SELLING) { nodes { title featuredImage { url(transform: { maxWidth: 240 }) } } } } }`,
        { id: sample })
      const p = d.collection?.products.nodes[0]
      return NextResponse.json({ product: p ? { title: p.title, image: p.featuredImage?.url ?? null } : null })
    }
    const out: CollectionRow[] = []
    let cursor: string | null = null
    const query = `
      query($cursor: String) {
        collections(first: 250, after: $cursor, sortKey: TITLE) {
          pageInfo { hasNextPage endCursor }
          nodes {
            id title handle
            productsCount { count }
            mf: metafield(namespace: "${NAMESPACE}", key: "${KEY}") { value }
          }
        }
      }`
    type Page = {
      collections: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null }
        nodes: { id: string; title: string; handle: string; productsCount: { count: number }; mf: { value: string } | null }[]
      }
    }
    do {
      const d: Page = await client.graphql<Page>(query, { cursor })
      for (const c of d.collections.nodes) {
        const legacy = LEGACY_TITLES.has(c.title.trim().toLowerCase())
        if (!GENDER.test(c.title.trim()) && !legacy) continue   // gendered collections only
        out.push({
          id: c.id,
          title: c.title,
          handle: c.handle,
          productsCount: c.productsCount?.count ?? 0,
          isCategory: c.mf?.value === 'true',
          legacy,
        })
      }
      cursor = d.collections.pageInfo.hasNextPage ? d.collections.pageInfo.endCursor : null
    } while (cursor)
    out.sort((a, b) => Number(b.id.split('/').pop()) - Number(a.id.split('/').pop()))
    return NextResponse.json({ collections: out })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Load failed' }, { status: 500 })
  }
}

interface Body {
  collectionId: string
  title?: string
  on: boolean
}

// POST — flag/unflag one collection as the PDP category collection
export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const body = (await req.json()) as Body
    if (!body.collectionId) return NextResponse.json({ error: 'collectionId is required' }, { status: 400 })
    const client = clientFromEnv()

    if (body.on) {
      const r = await client.graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
        `mutation($m: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $m) { userErrors { message } } }`,
        { m: [{ ownerId: body.collectionId, namespace: NAMESPACE, key: KEY, type: 'boolean', value: 'true' }] })
      if (r.metafieldsSet.userErrors.length) {
        return NextResponse.json({ error: r.metafieldsSet.userErrors.map(u => u.message).join('; ') }, { status: 400 })
      }
    } else {
      const r = await client.graphql<{ metafieldsDelete: { userErrors: { message: string }[] } }>(
        `mutation($m: [MetafieldIdentifierInput!]!) { metafieldsDelete(metafields: $m) { userErrors { message } } }`,
        { m: [{ ownerId: body.collectionId, namespace: NAMESPACE, key: KEY }] })
      if (r.metafieldsDelete.userErrors.length) {
        return NextResponse.json({ error: r.metafieldsDelete.userErrors.map(u => u.message).join('; ') }, { status: 400 })
      }
    }

    logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      body.on ? 'PDP Category Enabled' : 'PDP Category Disabled',
      `"${body.title ?? body.collectionId}" — ${body.on ? 'now' : 'no longer'} the PDP category collection (FAQ + breadcrumb)`,
      { history: { area: 'pdp_categories', subjectId: body.collectionId, subject: body.title } },
    )
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Save failed' }, { status: 500 })
  }
}
