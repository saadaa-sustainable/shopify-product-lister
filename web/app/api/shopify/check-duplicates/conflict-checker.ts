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
}

export function findConflicts(checks: ProductCheck[], existing: ExistingVariant[]): Conflict[] {
  const conflicts: Conflict[] = []
  for (const check of checks) {
    for (const sku of check.skus) {
      const match = existing.find(
        e => e.sku === sku && e.productTitle.toLowerCase() === check.title.toLowerCase()
      )
      if (match) {
        conflicts.push({ title: check.title, conflictingSku: sku })
      }
    }
  }
  return conflicts
}
