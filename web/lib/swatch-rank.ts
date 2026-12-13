export interface SwatchProduct {
  id: string
  handle: string
  title: string
  label: string
  url: string | null
  template: string
  styleCodes: string[]
  refs: string[] | null
  digest: string | null
}

export interface SwatchStock {
  sizes: number
  inStock: number
  units: number
}

export interface SwatchUpdate {
  id: string
  handle: string
  before: string[]
  after: string[]
  digest: string
}

export interface SwatchFamily {
  id: string
  label: string
  href?: string
  pages: number
  before: string[]
  after: string[]
  stock: Array<SwatchStock & { label: string }>
  updates: SwatchUpdate[]
  reason?: string
}

interface Owner {
  product: SwatchProduct
  refs: string[]
  visible: string[]
}

const supportedTemplates = new Set(['pdp-v2', 'yt-combo-bundle-template'])
export const SWATCH_FAMILY_UPDATE_LIMIT = 25

function catalogueGroups(products: SwatchProduct[]) {
  const byId = new Map<string, SwatchProduct>()
  const duplicateIds = new Set<string>()
  for (const product of products) {
    if (byId.has(product.id)) duplicateIds.add(product.id)
    else byId.set(product.id, product)
  }

  const ordered = [...byId.values()]
  if (ordered.every(({ id }) => /^(?:gid:\/\/shopify\/Product\/)?\d+$/.test(id))) {
    ordered.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
  }
  const groups = new Map<string, Owner[]>()
  for (const product of ordered) {
    const refs = product.refs
    if (!product.url || !refs || !refs.includes(product.id)) continue
    const visible = refs.filter(id => byId.get(id)?.url)
    const memberIds = [...new Set(visible)].sort()
    const invalidRefs = refs.some(id => !id || !byId.has(id)) || new Set(refs).size !== refs.length
    if (memberIds.length < 2 && !invalidRefs) continue
    const key = JSON.stringify(memberIds)
    const owner = { product, refs, visible }
    const group = groups.get(key)
    if (group) group.push(owner)
    else groups.set(key, [owner])
  }

  const families = [...groups.values()].filter(group => group.some(({ product }) => supportedTemplates.has(product.template)))
  return { byId, ordered, families, duplicateIds }
}

function invalidGroup(owners: Owner[], byId: ReadonlyMap<string, SwatchProduct>, duplicateIds: ReadonlySet<string>) {
  if (owners.some(({ product }) => !supportedTemplates.has(product.template))) {
    return 'A linked page uses an unsupported template.'
  }
  if (owners.some(({ refs }) => refs.some(id => duplicateIds.has(id)))) {
    return 'A linked product has a duplicate catalogue ID.'
  }
  if (owners.some(({ refs }) => refs.some(id => !id || !byId.has(id)))) {
    return 'A linked product is missing from the catalogue.'
  }
  if (owners.some(({ refs }) => new Set(refs).size !== refs.length)) {
    return 'A swatch list contains a duplicate product reference.'
  }
  if (owners.some(({ product }) => !product.digest?.trim())) {
    return 'A page is missing its Shopify compare digest.'
  }
}

/** Read stock for the published references, including siblings hosted by a different linked list. */
export function swatchStockTargets(products: SwatchProduct[]): SwatchProduct[] {
  const { families, byId, ordered, duplicateIds } = catalogueGroups(products)
  const ids = new Set(families
    .filter(owners => !invalidGroup(owners, byId, duplicateIds))
    .flatMap(owners => owners[0].visible))
  return ordered.filter(product => ids.has(product.id))
}

function consensus(owners: Owner[]) {
  const counts = new Map<string, { order: string[], count: number }>()
  for (const { visible } of owners) {
    const order = [...new Set(visible)]
    const key = JSON.stringify(order)
    const existing = counts.get(key)
    if (existing) existing.count++
    else counts.set(key, { order, count: 1 })
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0].order
}

function validStock(stock?: SwatchStock): stock is SwatchStock {
  return !!stock
    && [stock.sizes, stock.inStock, stock.units].every(Number.isSafeInteger)
    && stock.sizes > 0
    && stock.inStock >= 0
    && stock.inStock <= stock.sizes
    && (stock.inStock === 0 ? stock.units === 0 : stock.units >= stock.inStock)
}

function tier({ sizes, inStock }: SwatchStock) {
  if (inStock === sizes) return 2
  return inStock * 2 >= sizes ? 1 : 0
}

function compareStock(a: SwatchStock, b: SwatchStock) {
  const ra = tier(a)
  const rb = tier(b)
  return rb - ra || (ra > 0 ? b.units - a.units : 0)
}

/** Reorder the published portion of each existing list. Hidden members retain their exact slots. */
export function rankSwatchFamilies(products: SwatchProduct[], stock: ReadonlyMap<string, SwatchStock>): SwatchFamily[] {
  const { byId, families, duplicateIds } = catalogueGroups(products)
  const label = (id: string) => byId.get(id)?.label.trim() || byId.get(id)?.title || id

  return families.map(owners => {
    const anchor = owners[0].product
    const order = consensus(owners)
    const codes = [...new Set(order.flatMap(id => byId.get(id)?.styleCodes ?? []))].sort()
    const base: SwatchFamily = {
      id: anchor.handle, label: codes.join(' / ') || anchor.title, href: anchor.url ?? undefined,
      pages: owners.length, before: order.map(label), after: order.map(label), stock: [], updates: [],
    }
    const reason = invalidGroup(owners, byId, duplicateIds)
    if (reason) return { ...base, reason }

    const rankedStock = order.map(id => ({ id, metric: stock.get(id) }))
      .filter((row): row is { id: string; metric: SwatchStock } => validStock(row.metric))
    if (rankedStock.length !== order.length) return { ...base, reason: 'Sellable stock is missing or invalid for a linked colour.' }

    rankedStock.sort((a, b) => compareStock(a.metric, b.metric))
    const ranked = rankedStock.map(row => row.id)
    const liveIds = new Set(order)
    const updates: SwatchUpdate[] = []
    for (const { product, refs, visible } of owners) {
      if (visible.every((id, index) => id === ranked[index])) continue
      let index = 0
      const after = refs.map(id => liveIds.has(id) ? ranked[index++] : id)
      updates.push({ id: product.id, handle: product.handle, before: refs, after, digest: product.digest! })
    }
    if (updates.length > SWATCH_FAMILY_UPDATE_LIMIT) {
      return { ...base, reason: 'More than 25 pages would change together. Shopify cannot update this family atomically.' }
    }

    return { ...base, after: ranked.map(label), stock: rankedStock.map(({ id, metric }) => ({ label: label(id), ...metric })), updates }
  })
}
