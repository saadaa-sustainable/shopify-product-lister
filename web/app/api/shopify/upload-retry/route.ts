import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { buildMetafieldValue, MetafieldValueError, UnsupportedMetafieldType } from '@/lib/metafield-builder'
import { metafieldColumns } from '@/lib/product-payload'
import type { MetafieldOutcome } from '@/context/wizard'

export const runtime = 'nodejs'

/**
 * Re-runs the parts of an upload that can fail after the product itself exists: metafields,
 * the taxonomy category, and channel publication. A row that created its product but lost its
 * metafields does not need the product made a second time, so this never creates anything.
 */
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader'].includes(user.role)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { productId, row, suggestedCategory } = await req.json() as {
    productId?: string
    row?: Record<string, string>
    suggestedCategory?: string
  }
  if (!productId || !row) return NextResponse.json({ error: 'productId and row are required' }, { status: 400 })

  const ownerGid = productId.startsWith('gid://') ? productId : `gid://shopify/Product/${productId}`
  const client = clientFromEnv()
  await client.loadMetafieldDefinitions()

  const exists = await client.graphql<{ product: { id: string; title: string } | null }>(
    `query($id: ID!) { product(id: $id) { id title } }`, { id: ownerGid })
  if (!exists.product) return NextResponse.json({ error: 'That product no longer exists in Shopify' }, { status: 404 })

  const metafields: MetafieldOutcome[] = []
  const categoryErrors: string[] = []
  let categorySet: string | undefined
  let channelsPublished = 0
  let channelsErrors: string[] = []

  const typedInputs: { namespace: string; key: string; type: string; value: string; ownerId: string }[] = []
  const inputToOutcomeIdx: number[] = []
  for (const { ns, key, raw } of metafieldColumns(row)) {
    const def = client.getMetafieldDef(ns, key)
    if (!def) { metafields.push({ namespace: ns, key, status: 'error', detail: 'definition not found' }); continue }
    try {
      const result = await buildMetafieldValue(def, raw, client)
      if (!result) { metafields.push({ namespace: ns, key, status: 'skipped', detail: 'empty' }); continue }
      inputToOutcomeIdx.push(metafields.length)
      metafields.push({ namespace: ns, key, status: 'pending', detail: '' })
      typedInputs.push({ namespace: ns, key, type: result.typeName, value: result.value, ownerId: ownerGid })
    } catch (e) {
      const msg = e instanceof MetafieldValueError || e instanceof UnsupportedMetafieldType ? e.message : String(e)
      metafields.push({ namespace: ns, key, status: 'error', detail: msg })
    }
  }

  if (typedInputs.length) {
    try {
      const res = await client.graphql<{ metafieldsSet: { metafields: { namespace: string; key: string }[]; userErrors: { field: string; message: string }[] } }>(
        `mutation Set($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { metafields { namespace key } userErrors { field message } } }`,
        { metafields: typedInputs })
      const ok = new Set(res.metafieldsSet.metafields.map(m => `${m.namespace}.${m.key}`))
      const userErrors = res.metafieldsSet.userErrors ?? []
      typedInputs.forEach((inp, i) => {
        const pos = inputToOutcomeIdx[i]
        if (ok.has(`${inp.namespace}.${inp.key}`)) metafields[pos] = { ...metafields[pos], status: 'ok', detail: '' }
        else {
          const matched = userErrors.find(ue => ue.field?.includes(inp.key))
          metafields[pos] = { ...metafields[pos], status: 'error', detail: matched ? `${matched.field}: ${matched.message}` : 'rejected by Shopify' }
        }
      })
    } catch (e) {
      for (const pos of inputToOutcomeIdx) metafields[pos] = { ...metafields[pos], status: 'error', detail: `GraphQL call failed: ${e}` }
    }
  }

  if (suggestedCategory) {
    try {
      const catGid = await client.findTaxonomyCategoryId(suggestedCategory)
      if (catGid) {
        const errs = await client.setProductCategory(ownerGid, catGid)
        if (errs.length) categoryErrors.push(...errs)
        else categorySet = suggestedCategory
      } else categoryErrors.push(`No taxonomy match for '${suggestedCategory}'`)
    } catch (e) { categoryErrors.push(`Category set failed: ${e}`) }
  }

  try {
    const published = await client.publishToAllChannels(ownerGid)
    channelsPublished = published.published
    channelsErrors = published.errors
  } catch (e) { channelsErrors.push(String(e)) }

  const mfOk = metafields.filter(m => m.status === 'ok').length
  const failed = metafields.some(m => m.status === 'error') || channelsErrors.length > 0 || categoryErrors.length > 0
  logChange(user.name || user.email, user.role, 'Upload Row Retried',
    `"${exists.product.title}" — metafields ${mfOk}/${metafields.length}, channels ${channelsPublished}${failed ? ' [still partial]' : ''}`)

  return NextResponse.json({
    ok: !failed,
    productId: ownerGid,
    metafieldsOk: mfOk,
    metafieldsTotal: metafields.length,
    channelsPublished,
    categorySet,
    issues: [
      ...metafields.filter(m => m.status === 'error').map(m => `${m.namespace}.${m.key}: ${m.detail}`),
      ...channelsErrors,
      ...categoryErrors,
    ],
  })
}
