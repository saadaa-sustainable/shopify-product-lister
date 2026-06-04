export interface ProductCheck {
  title: string
  skus: string[]
}

export interface ExistingVariant {
  sku: string
  productTitle: string
}

export interface Conflict {
  title: string
  conflictingSku: string
  reason: 'sku_and_title' | 'title_only'
}

export function findConflicts(
  checks: ProductCheck[],
  existingVariants: ExistingVariant[],
  existingTitles: string[],
): Conflict[] {
  const conflicts: Conflict[] = []
  const existingTitlesLower = existingTitles.map(t => t.toLowerCase())

  for (const check of checks) {
    const titleLower = check.title.toLowerCase()

    // SKU + title match (exact duplicate including variants)
    for (const sku of check.skus) {
      const match = existingVariants.find(
        e => e.sku === sku && e.productTitle.toLowerCase() === titleLower
      )
      if (match) {
        conflicts.push({ title: check.title, conflictingSku: sku, reason: 'sku_and_title' })
        break
      }
    }

    // Title-only match (product exists but may have no SKUs yet)
    if (!conflicts.find(c => c.title === check.title)) {
      if (existingTitlesLower.includes(titleLower)) {
        conflicts.push({ title: check.title, conflictingSku: '', reason: 'title_only' })
      }
    }
  }

  return conflicts
}
