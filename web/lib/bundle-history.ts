import type { BundleDraft } from './bundle-workspace'

export interface BundleHistoryEntry {
  auditId?: string
  status?: 'pending' | 'saved' | 'partial' | 'failed'
  at: string
  by: string
  email?: string
  parentId: string
  changes: string[]
  before: BundleDraft
  after: BundleDraft
  partial?: boolean
}

export function describeBundleChange(before: BundleDraft, after: BundleDraft): string[] {
  const changes: string[] = []
  if (before.title.trim() !== after.title.trim()) changes.push(`Name: ${before.title} → ${after.title}`)
  if (Number(before.price) !== Number(after.price)) changes.push(`Selling price: ₹${before.price} → ₹${after.price}`)
  if ((before.compareAtPrice ? Number(before.compareAtPrice) : null) !== (after.compareAtPrice ? Number(after.compareAtPrice) : null)) changes.push(`Compare-at price: ₹${before.compareAtPrice || '—'} → ₹${after.compareAtPrice || '—'}`)
  if (before.slotCount !== after.slotCount) changes.push(`Items in bundle: ${before.slotCount} → ${after.slotCount}`)
  if (before.source === 'combo_family' && after.source === 'combo_family' && before.styleCode.trim().toUpperCase() !== after.styleCode.trim().toUpperCase()) {
    changes.push(`Product family tag: ${before.styleCode} → ${after.styleCode}`)
  }
  if (before.source === 'combo_config' && after.source === 'combo_config') {
    for (const slot of after.slots) {
      const old = before.slots.find(s => s.index === slot.index)
      const oldByHandle = new Map((old?.choices ?? []).map(c => [c.handle.toLowerCase(), c]))
      const newByHandle = new Map(slot.choices.map(c => [c.handle.toLowerCase(), c]))
      for (const choice of old?.choices ?? []) {
        const next = newByHandle.get(choice.handle.toLowerCase())
        if (!next) changes.push(`Item ${slot.index} colour removed: ${choice.color}`)
        else if (next.color !== choice.color) changes.push(`Item ${slot.index} colour: ${choice.color} → ${next.color}`)
      }
      for (const choice of slot.choices) {
        if (!oldByHandle.has(choice.handle.toLowerCase())) changes.push(`Item ${slot.index} colour added: ${choice.color}`)
      }
      const oldOrder = (old?.choices ?? []).map(c => c.handle.toLowerCase()).join('|')
      const newOrder = slot.choices.map(c => c.handle.toLowerCase()).join('|')
      if (oldOrder !== newOrder && oldByHandle.size === newByHandle.size &&
          [...oldByHandle.keys()].every(handle => newByHandle.has(handle))) {
        changes.push(`Item ${slot.index} colour order: ${(old?.choices ?? []).map(c => c.color).join(', ')} → ${slot.choices.map(c => c.color).join(', ')}`)
      }
    }
  }
  return changes
}

export function appendBundleHistory(
  entries: BundleHistoryEntry[],
  edit: { by: string; email?: string; at?: string; parentId: string; before: BundleDraft; after: BundleDraft;
    partial?: boolean; auditId?: string; status?: BundleHistoryEntry['status'] },
): BundleHistoryEntry[] {
  const changes = describeBundleChange(edit.before, edit.after)
  if (!changes.length) return entries
  return [{
    at: edit.at ?? new Date().toISOString(), by: edit.by, ...(edit.email ? { email: edit.email } : {}),
    ...(edit.auditId ? { auditId: edit.auditId } : {}), ...(edit.status ? { status: edit.status } : {}),
    parentId: edit.parentId, changes,
    before: structuredClone(edit.before), after: structuredClone(edit.after),
    ...(edit.partial ? { partial: true } : {}),
  }, ...entries]
}
