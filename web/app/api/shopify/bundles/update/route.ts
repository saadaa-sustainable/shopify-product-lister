import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { clientFromEnv } from '@/lib/shopify-client'
import { fieldsFromSlots, isBundleParent, parseChoices, serialiseChoices } from '@/lib/bundles'
import { isBundleDraftShape, validateBundleDraft } from '@/lib/bundle-workspace'

export const runtime = 'nodejs'

type UserError = { message: string }
type ProductRef = {
  __typename: string
  id?: string
  title?: string
  status?: string
  templateSuffix?: string | null
  family?: { value: string } | null
  legacy?: { value: string } | null
  variants?: { nodes: { id: string; price: string; compareAtPrice: string | null }[] }
}
type Metaobject = {
  id: string
  type: string
  fields: { key: string; value: string | null }[]
  referencedBy: { pageInfo: { hasNextPage: boolean }; nodes: { referencer: ProductRef }[] }
}

const METAOBJECT = `query BundleForEdit($id: ID!) {
  metaobject(id: $id) {
    id type fields { key value }
    referencedBy(first: 50) {
      pageInfo { hasNextPage }
      nodes { referencer { __typename ... on Product {
        id title status templateSuffix
        family: metafield(namespace: "custom", key: "combo_family") { value }
        legacy: metafield(namespace: "custom", key: "combo_config") { value }
        variants(first: 1) { nodes { id price compareAtPrice } }
      } } }
    }
  }
}`

const error = (message: string, status: number) => NextResponse.json({ error: message }, { status })

/** Edit only existing bundle configuration and its selected parent product. No offer IDs, tags, media or publish state change. */
export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return error('Sign in to edit bundles.', 401)
  if (user.role !== 'admin' && user.role !== 'uploader') return error('You cannot edit bundles.', 403)

  let body: Record<string, unknown>
  try { body = await req.json() as Record<string, unknown> }
  catch { return error('Invalid request.', 400) }

  if (!body || Array.isArray(body) || typeof body !== 'object') return error('Invalid request.', 400)

  const id = body.id
  const parentId = body.parentId
  const draft = body.draft
  const expected = body.expected
  if (typeof id !== 'string' || !/^gid:\/\/shopify\/Metaobject\/\d+$/.test(id) ||
      typeof parentId !== 'string' || !/^gid:\/\/shopify\/Product\/\d+$/.test(parentId) ||
      !isBundleDraftShape(draft) || !isBundleDraftShape(expected) || draft.source !== expected.source) {
    return error('Choose an existing bundle product.', 400)
  }
  const checked = validateBundleDraft(draft)
  if (!checked.valid) return NextResponse.json({ error: 'Fix the highlighted fields.', fields: checked.errors }, { status: 400 })

  try {
    const client = clientFromEnv()
    const current = (await client.graphql<{ metaobject: Metaobject | null }>(METAOBJECT, { id })).metaobject
    if (!current || current.type !== draft.source) return error('Bundle changed or no longer exists. Refresh and try again.', 409)
    if (current.referencedBy.pageInfo.hasNextPage) return error('This bundle is linked to too many products to edit safely here.', 409)

    const referencers = current.referencedBy.nodes.map(n => n.referencer)
    if (referencers.some(p => p.__typename !== 'Product' || !isBundleParent(p.templateSuffix) ||
        (draft.source === 'combo_family' ? p.family?.value : p.legacy?.value) !== id)) {
      return error('Bundle has an unexpected Shopify reference. Review its linked products before editing.', 409)
    }
    const parents = referencers
    const parent = parents.find(p => p.id === parentId)
    if (!parent) return error('Selected product no longer uses this bundle. Refresh and try again.', 409)
    if (parents.length > 1 && body.confirmShared !== true) {
      return error(`This configuration is used by ${parents.length} products. Confirm the shared change first.`, 409)
    }
    const variant = parent.variants?.nodes[0]
    if (!variant) return error('Bundle product has no price variant. Edit it in Shopify first.', 409)

    const previous = Object.fromEntries(current.fields.map(f => [f.key, f.value ?? '']))
    const normalized = (key: string) => key.startsWith('color_size_') ? serialiseChoices(parseChoices(previous[key])) : (previous[key] ?? '')
    const expectedFields = expected.source === 'combo_family'
      ? [{ key: 'pack_size', value: String(expected.slotCount) }, { key: 'style_code', value: expected.styleCode.trim().toUpperCase() }]
      : fieldsFromSlots(expected.slots)
    if (parent.title !== expected.title || Number(variant.price) !== Number(expected.price) ||
        (variant.compareAtPrice ?? '') !== expected.compareAtPrice.trim() ||
        expectedFields.some(f => normalized(f.key) !== f.value)) {
      return error('Bundle changed since this editor opened. Refresh and review current values before saving.', 409)
    }

    if (draft.source === 'combo_family') {
      // ponytail: family/pack edits need dependent parent tags, media and metadata reconciliation; allow name/price only until that workflow exists.
      if (String(draft.slotCount) !== previous.pack_size || draft.styleCode.trim().toUpperCase() !== previous.style_code) {
        return error('Items and product family cannot change here yet. Create a new bundle for a different family or pack size.', 400)
      }
    } else {
      const packFromTitle = (title: string) => Number(title.match(/\bPick Any\s+([2-6])\b/i)?.[1] ?? 0)
      if (parents.some(p => packFromTitle(p.title ?? '') !== draft.slotCount) || packFromTitle(draft.title) !== draft.slotCount) {
        return error('Pack size must match every linked Pick Any product. Changing pack size needs FlyBundles review.', 400)
      }
      const handles = [...new Set(draft.slots.flatMap(s => s.choices.map(c => c.handle.trim().toLowerCase())))]
      if (handles.length > 100) return error('Choose at most 100 colour products.', 400)
      if (draft.slots.some(slot => {
        const existing = new Set(parseChoices(previous[`color_size_${slot.index}`]).map(c => c.handle.toLowerCase()))
        return slot.choices.some(c => !existing.has(c.handle.trim().toLowerCase()))
      })) {
        return error('New or moved colour products need FlyBundles offer review first. Use original colours in each item.', 400)
      }
      const query = handles.map(h => `handle:${JSON.stringify(h)}`).join(' OR ')
      const found = (await client.graphql<{ products: { nodes: { handle: string; status: string; templateSuffix: string | null }[] } }>(
        `query BundleChoices($q: String!, $first: Int!) { products(query: $q, first: $first) {
          nodes { handle status templateSuffix }
        } }`, { q: query, first: handles.length },
      )).products.nodes
      const valid = new Set(found.filter(p => p.status === 'ACTIVE' && !isBundleParent(p.templateSuffix)).map(p => p.handle.toLowerCase()))
      const missing = handles.filter(h => !valid.has(h))
      if (missing.length) return error(`${missing.length} selected colour product(s) are missing, inactive or bundles. Refresh the choices.`, 400)
    }

    const fields = draft.source === 'combo_family'
      ? [{ key: 'pack_size', value: String(draft.slotCount) }, { key: 'style_code', value: draft.styleCode.trim().toUpperCase() }]
      : fieldsFromSlots(draft.slots)
    const changedFields = fields.filter(f => normalized(f.key) !== f.value)
    const changed: string[] = []

    if (parent.title !== draft.title.trim()) {
      const r = await client.graphql<{ productUpdate: { userErrors: UserError[] } }>(
        `mutation BundleTitle($product: ProductUpdateInput!) {
          productUpdate(product: $product) { userErrors { message } }
        }`, { product: { id: parentId, title: draft.title.trim() } },
      )
      if (r.productUpdate.userErrors.length) return error('Name did not save. No further changes made.', 502)
      changed.push('name')
    }
    const compareAt = draft.compareAtPrice.trim() || null
    if (Number(variant.price) !== Number(draft.price) || (variant.compareAtPrice ?? null) !== compareAt) {
      const r = await client.graphql<{ productVariantsBulkUpdate: { userErrors: UserError[] } }>(
        `mutation BundlePrice($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
          productVariantsBulkUpdate(productId: $productId, variants: $variants) { userErrors { message } }
        }`, { productId: parentId, variants: [{ id: variant.id, price: draft.price, compareAtPrice: compareAt }] },
      )
      if (r.productVariantsBulkUpdate.userErrors.length) {
        return NextResponse.json({ error: 'Price did not save. Reload before retrying.', changed }, { status: 502 })
      }
      changed.push('price')
    }
    if (changedFields.length) {
      const r = await client.updateMetaobject(id, changedFields)
      if (r.userErrors.length) return NextResponse.json({ error: 'Colour configuration did not save. Reload before retrying.', changed }, { status: 502 })
      changed.push('choices')
    }

    if (changed.length) void logChange(user.name, user.role, 'Bundle updated', `${draft.title.trim()} · ${id} · ${changed.join(', ')} · ${parents.length} linked product(s)`)
    return NextResponse.json({ changed, productsAffected: parents.length })
  } catch (e) {
    console.error('Bundle update failed', { user: user.name, id, parentId, error: e })
    return error('Could not save bundle. Reload and check its current values before retrying.', 502)
  }
}
