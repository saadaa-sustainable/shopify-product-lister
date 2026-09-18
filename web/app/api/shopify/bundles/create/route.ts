import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import {
  MAX_SLOTS, MIN_SLOTS, TEMPLATE_SUFFIX, VENDOR,
  categoryOf, colourOf, familyHandle, genderOf, isBundleParent, majority, tagsFor,
} from '@/lib/bundle-create'

export const runtime = 'nodejs'

interface CreateBody {
  title: string
  slotCount: number
  /** The product tag the colours come from, e.g. SDCP. */
  styleCode: string
  price: string
  compareAtPrice?: string
}

interface UserError { field?: string[] | null; message: string }

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

function firstError(errors?: UserError[] | null): string | null {
  if (!errors?.length) return null
  return errors.map(e => `${(e.field ?? []).join('.')}: ${e.message}`).join('; ')
}

interface Member {
  id: string
  handle: string
  title: string
  productType: string | null
  templateSuffix: string | null
  totalInventory: number | null
  featuredImage: { url: string } | null
  spec: { value: string } | null
  kiwi: { value: string } | null
  chart: { value: string } | null
  collections: { nodes: { faq: { value: string } | null }[] }
}

const MEMBERS = `
  query ($q: String!) {
    products(query: $q, first: 60) {
      nodes {
        id handle title productType templateSuffix totalInventory
        featuredImage { url }
        spec: metafield(namespace: "custom", key: "product_specification") { value }
        kiwi: metafield(namespace: "custom", key: "data_sizing_id_kiwi") { value }
        chart: metafield(namespace: "custom", key: "size_chart_json") { value }
        collections(first: 25) { nodes { faq: metafield(namespace: "custom", key: "faq2") { value } } }
      }
    }
  }
`

/**
 * Create a "Pick Any N" bundle end to end, matching the 26 built by
 * scripts/create_pick_any_5.py in the theme repo:
 *
 *   1. a `combo_family` metaobject — pack size + style code, ACTIVE, readable handle
 *   2. a DRAFT parent product on the Pick Any template
 *   3. price + compare-at
 *   4. metafields derived from the family, never typed: category, specification,
 *      FAQ (from the collection), size chart
 *   5. media: each colour's first image, best sellers first
 *
 * The colours themselves are NOT stored. The PDP resolves them from the style code
 * at render time, so a new colourway joins every bundle by itself and an
 * out-of-stock one is never offered.
 *
 * No flyBundles offer id: these bundles add their lines with grouping properties
 * instead. Left DRAFT because publishing is a merchandising decision.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as CreateBody
    const title = body.title?.trim()
    const styleCode = body.styleCode?.trim().toUpperCase()
    const slotCount = Number(body.slotCount)

    if (!title) return fail('A bundle name is required.')
    if (!styleCode) return fail('A style code is required — it is where the colours come from.')
    if (!Number.isInteger(slotCount) || slotCount < MIN_SLOTS || slotCount > MAX_SLOTS) {
      return fail(`Pack size must be a whole number between ${MIN_SLOTS} and ${MAX_SLOTS}.`)
    }
    if (!/^\d+(\.\d{1,2})?$/.test(body.price ?? '')) return fail('Price must be a number, e.g. 2999.')

    const client = clientFromEnv()
    const gender = genderOf(title)

    // ── the family ────────────────────────────────────────────────────────────
    const nodes = (await client.graphql<{ products: { nodes: Member[] } }>(
      MEMBERS, { q: `status:active AND tag:"${styleCode}"` },
    )).products.nodes

    let members = nodes.filter(n => !isBundleParent(n.templateSuffix))
    if (gender) {
      // One tag can hold more than one audience — SUOST carries men's, women's and
      // unisex tees — so a gendered bundle only counts its own.
      members = members.filter(n => {
        const who = `${n.title} ${n.productType ?? ''}`
        const isMen = /\bmen\b/i.test(who) && !/\bwomen\b/i.test(who)
        return gender === 'Men' ? isMen : /\bwomen\b/i.test(who)
      })
    }
    if (members.length < slotCount) {
      return fail(
        `Only ${members.length} active products carry "${styleCode}"${gender ? ` for ${gender}` : ''}, ` +
        `but the bundle needs ${slotCount}.`,
      )
    }
    members.sort((a, b) => (b.totalInventory ?? 0) - (a.totalInventory ?? 0))

    // ── 1. combo_family ───────────────────────────────────────────────────────
    const metaRes = await client.graphql<{
      metaobjectCreate: { metaobject: { id: string; handle: string } | null; userErrors: UserError[] }
    }>(
      `mutation ($m: MetaobjectCreateInput!) {
        metaobjectCreate(metaobject: $m) { metaobject { id handle } userErrors { field message } } }`,
      {
        m: {
          type: 'combo_family',
          handle: familyHandle(slotCount, styleCode, gender || undefined),
          // Publishable metaobjects default to DRAFT, and a draft one is invisible
          // to the storefront — the PDP would resolve no colours at all.
          capabilities: { publishable: { status: 'ACTIVE' } },
          fields: [
            { key: 'pack_size', value: String(slotCount) },
            { key: 'style_code', value: styleCode },
          ],
        },
      },
    )
    const metaErr = firstError(metaRes.metaobjectCreate.userErrors)
    if (metaErr || !metaRes.metaobjectCreate.metaobject) {
      return fail(`Could not create the combo: ${metaErr}`, 502)
    }
    const combo = metaRes.metaobjectCreate.metaobject

    // ── 2. parent product ─────────────────────────────────────────────────────
    const category = categoryOf(title)
    const prodRes = await client.graphql<{
      productCreate: {
        product: { id: string; handle: string; variants: { nodes: { id: string }[] } } | null
        userErrors: UserError[]
      }
    }>(
      `mutation ($input: ProductInput!) {
        productCreate(input: $input) {
          product { id handle variants(first: 1) { nodes { id } } }
          userErrors { field message } } }`,
      {
        input: {
          title, vendor: VENDOR, productType: title,
          templateSuffix: TEMPLATE_SUFFIX, status: 'DRAFT',
          tags: tagsFor(slotCount, category),
        },
      },
    )
    const prodErr = firstError(prodRes.productCreate.userErrors)
    if (prodErr || !prodRes.productCreate.product) {
      return fail(`Combo ${combo.handle} was created, but the product failed: ${prodErr}`, 502)
    }
    const product = prodRes.productCreate.product

    // ── 3. price ──────────────────────────────────────────────────────────────
    const warnings: string[] = []
    const variantId = product.variants.nodes[0]?.id
    if (variantId) {
      const variant: Record<string, string> = { id: variantId, price: body.price }
      const compareAt = body.compareAtPrice?.trim()
      if (compareAt && /^\d+(\.\d{1,2})?$/.test(compareAt)) variant.compareAtPrice = compareAt
      const priceRes = await client.graphql<{ productVariantsBulkUpdate: { userErrors: UserError[] } }>(
        `mutation ($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
          productVariantsBulkUpdate(productId: $productId, variants: $variants) { userErrors { field message } } }`,
        { productId: product.id, variants: [variant] },
      )
      const err = firstError(priceRes.productVariantsBulkUpdate.userErrors)
      if (err) warnings.push(`The price did not save: ${err}`)
    } else {
      warnings.push('The product has no default variant, so no price was set.')
    }

    // ── 4. metafields, all derived from the family ───────────────────────────
    const spec = majority(members.map(m => m.spec?.value))
    const faq = majority(members.flatMap(m => m.collections.nodes.map(c => c.faq?.value)))
    const kiwi = majority(members.map(m => m.kiwi?.value))
    const chart = majority(members.map(m => m.chart?.value))

    const metafields: Record<string, string>[] = [
      { ownerId: product.id, namespace: 'custom', key: 'combo_family', type: 'metaobject_reference', value: combo.id },
      { ownerId: product.id, namespace: 'custom', key: 'category_filter_name', type: 'single_line_text_field', value: category },
    ]
    if (spec) metafields.push({ ownerId: product.id, namespace: 'custom', key: 'product_specification', type: 'metaobject_reference', value: spec })
    if (faq) metafields.push({ ownerId: product.id, namespace: 'custom', key: 'faq2', type: 'metaobject_reference', value: faq })
    if (kiwi) metafields.push({ ownerId: product.id, namespace: 'custom', key: 'data_sizing_id_kiwi', type: 'multi_line_text_field', value: kiwi })
    if (chart) metafields.push({ ownerId: product.id, namespace: 'custom', key: 'size_chart_json', type: 'json', value: chart })
    else warnings.push('No member carries a size chart, so this bundle has none. Assign one in Size Charts.')

    const mfRes = await client.graphql<{ metafieldsSet: { userErrors: UserError[] } }>(
      `mutation ($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) { userErrors { field message } } }`,
      { metafields },
    )
    const mfErr = firstError(mfRes.metafieldsSet.userErrors)
    if (mfErr) warnings.push(`Some metafields did not save: ${mfErr}`)

    // ── 5. media: one image per colour, best sellers first ───────────────────
    const media = members
      .filter(m => m.featuredImage?.url)
      .map(m => ({
        mediaContentType: 'IMAGE',
        originalSource: m.featuredImage!.url,
        alt: `${title} - ${colourOf(m.title, m.productType)}`,
      }))
    if (media.length) {
      const mediaRes = await client.graphql<{ productCreateMedia: { mediaUserErrors: UserError[] } }>(
        `mutation ($productId: ID!, $media: [CreateMediaInput!]!) {
          productCreateMedia(productId: $productId, media: $media) { mediaUserErrors { field message } } }`,
        { productId: product.id, media },
      )
      const err = firstError(mediaRes.productCreateMedia.mediaUserErrors)
      if (err) warnings.push(`Some images did not attach: ${err}`)
    }

    return NextResponse.json({
      metaobject: combo,
      product: { id: product.id, handle: product.handle, title },
      colours: members.length,
      images: media.length,
      warnings,
    })
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Create failed', 500)
  }
}
