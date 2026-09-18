import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { MAX_SLOTS, bundleTags, serialiseChoices, type BundleChoice } from '@/lib/bundles'

export const runtime = 'nodejs'

const VENDOR = 'सादा / SAADAA'
const TEMPLATE_SUFFIX = 'pick-any-5-color-size'

interface CreateBody {
  title: string
  slotCount: number
  choices: BundleChoice[]
  price: string
  compareAtPrice?: string
  /** e.g. "cotton pant" — only used to mirror the existing tag convention. */
  family?: string
}

interface UserError { field?: string[] | null; message: string }

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

function firstError(errors: UserError[] | undefined | null): string | null {
  if (!errors || errors.length === 0) return null
  return errors.map(e => `${(e.field ?? []).join('.')}: ${e.message}`).join('; ')
}

/**
 * Create a "Pick Any N" bundle end to end, so nobody has to touch the Shopify
 * admin or the theme:
 *
 *   1. a `combo_config` metaobject holding the same colour list in N slots
 *   2. a DRAFT parent product on the Pick Any template
 *   3. its price on the default variant
 *   4. `custom.combo_config` on that product
 *
 * The flyBundles offer id is NOT set here — offers are created in that app, and a
 * bundle without one cannot be sold. The response says so, and the list screen
 * flags it until someone fills it in.
 *
 * Deliberately left DRAFT — publishing is a merchandising decision, and a live
 * bundle with a wrong offer id charges the wrong amount.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as CreateBody
    const title = body.title?.trim()
    const slotCount = Number(body.slotCount)
    const choices = (body.choices ?? []).filter(c => c?.handle?.trim())

    if (!title) return fail('A bundle name is required.')
    if (!Number.isInteger(slotCount) || slotCount < 2 || slotCount > MAX_SLOTS) {
      return fail(`Slot count must be a whole number between 2 and ${MAX_SLOTS}.`)
    }
    if (choices.length < 2) return fail('Pick at least two products for shoppers to choose between.')
    if (!/^\d+(\.\d{1,2})?$/.test(body.price ?? '')) return fail('Price must be a number, e.g. 2500 or 2500.00.')

    const client = clientFromEnv()

    // 1 — metaobject. Every slot offers the same colour list, matching how the
    //     existing 95 combos are built.
    const serialised = serialiseChoices(choices)
    const fields = Array.from({ length: MAX_SLOTS }, (_, i) => ({
      key: `color_size_${i + 1}`,
      value: i < slotCount ? serialised : '',
    }))

    const metaRes = await client.graphql<{
      metaobjectCreate: { metaobject: { id: string; handle: string } | null; userErrors: UserError[] }
    }>(
      `mutation ($metaobject: MetaobjectCreateInput!) {
        metaobjectCreate(metaobject: $metaobject) {
          metaobject { id handle }
          userErrors { field message }
        }
      }`,
      { metaobject: { type: 'combo_config', fields } },
    )
    const metaErr = firstError(metaRes.metaobjectCreate.userErrors)
    if (metaErr || !metaRes.metaobjectCreate.metaobject) return fail(`Could not create the combo: ${metaErr}`, 502)
    const metaobject = metaRes.metaobjectCreate.metaobject

    // 2 — parent product, shaped like the existing Pick Any parents.
    const productRes = await client.graphql<{
      productCreate: {
        product: { id: string; handle: string; variants: { nodes: { id: string }[] } } | null
        userErrors: UserError[]
      }
    }>(
      `mutation ($input: ProductInput!) {
        productCreate(input: $input) {
          product { id handle variants(first: 1) { nodes { id } } }
          userErrors { field message }
        }
      }`,
      {
        input: {
          title,
          vendor: VENDOR,
          productType: `pack of ${slotCount} color size combo`,
          templateSuffix: TEMPLATE_SUFFIX,
          status: 'DRAFT',
          tags: bundleTags(slotCount, body.family ?? ''),
        },
      },
    )
    const prodErr = firstError(productRes.productCreate.userErrors)
    if (prodErr || !productRes.productCreate.product) {
      return fail(`Combo ${metaobject.handle} was created, but the product failed: ${prodErr}`, 502)
    }
    const product = productRes.productCreate.product

    // 3 — price on the auto-created default variant.
    const variantId = product.variants.nodes[0]?.id
    const priceWarning = variantId
      ? await setPrice(client, product.id, variantId, body.price, body.compareAtPrice)
      : 'The product has no default variant, so no price was set.'

    // 4 — wire the combo and the offer id onto the product.
    const metafields: { ownerId: string; namespace: string; key: string; type: string; value: string }[] = [
      { ownerId: product.id, namespace: 'custom', key: 'combo_config', type: 'metaobject_reference', value: metaobject.id },
      { ownerId: product.id, namespace: 'custom', key: 'category_filter_name', type: 'single_line_text_field', value: `Pick any ${slotCount}` },
    ]
    const mfRes = await client.graphql<{ metafieldsSet: { userErrors: UserError[] } }>(
      `mutation ($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) { userErrors { field message } }
      }`,
      { metafields },
    )
    const mfErr = firstError(mfRes.metafieldsSet.userErrors)
    if (mfErr) return fail(`Product ${product.handle} was created, but its metafields failed: ${mfErr}`, 502)

    return NextResponse.json({
      metaobject,
      product: { id: product.id, handle: product.handle, title },
      // A bundle with no flyBundles offer cannot be sold: the PDP falls back to the
      // theme's hardcoded map, which will not contain a brand-new handle, and Add to
      // Cart refuses. Offer IDs are configured in the flyBundles app, not here, so
      // say it plainly rather than let it fail in front of a shopper.
      warnings: [
        ...(priceWarning ? [priceWarning] : []),
        'Set this bundle up in the flyBundles app before publishing — without an offer, Add to Cart will refuse it.',
      ],
    })
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Create failed', 500)
  }
}

/** Returns a warning string when the price could not be applied, else null. */
async function setPrice(
  client: ShopifyClient,
  productId: string,
  variantId: string,
  price: string,
  compareAtPrice?: string,
): Promise<string | null> {
  const variant: Record<string, string> = { id: variantId, price }
  if (compareAtPrice && /^\d+(\.\d{1,2})?$/.test(compareAtPrice)) variant.compareAtPrice = compareAtPrice

  const res = await client.graphql<{ productVariantsBulkUpdate: { userErrors: UserError[] } }>(
    `mutation ($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
      productVariantsBulkUpdate(productId: $productId, variants: $variants) {
        userErrors { field message }
      }
    }`,
    { productId, variants: [variant] },
  )
  const err = firstError(res.productVariantsBulkUpdate.userErrors)
  return err ? `The product was created but its price did not save: ${err}` : null
}
