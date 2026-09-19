import { MAX_SLOTS, type BundleSlot } from './bundles'

export type BundleDraft = {
  title: string
  slotCount: number
  price: string
  compareAtPrice: string
} & (
  | { source: 'combo_family'; styleCode: string }
  | { source: 'combo_config'; slots: BundleSlot[] }
)

export function isBundleDraftShape(value: unknown): value is BundleDraft {
  if (!value || typeof value !== 'object') return false
  const draft = value as Record<string, unknown>
  if (typeof draft.title !== 'string' || typeof draft.price !== 'string' ||
      typeof draft.compareAtPrice !== 'string' || typeof draft.slotCount !== 'number') return false
  if (draft.source === 'combo_family') return typeof draft.styleCode === 'string'
  if (draft.source !== 'combo_config' || !Array.isArray(draft.slots) || draft.slots.length > MAX_SLOTS) return false
  return draft.slots.every(slot => slot && typeof slot.index === 'number' && Array.isArray(slot.choices) &&
    slot.choices.length <= 100 && slot.choices.every((choice: unknown) => {
      if (!choice || typeof choice !== 'object') return false
      const c = choice as Record<string, unknown>
      return typeof c.color === 'string' && typeof c.handle === 'string'
    }))
}

export function validateBundleDraft(draft: BundleDraft): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const title = draft.title.trim()
  if (!title || title.length > 255) errors.title = 'Enter a name under 255 characters.'
  if (!Number.isInteger(draft.slotCount) || draft.slotCount < 2 || draft.slotCount > MAX_SLOTS) {
    errors.slotCount = `Choose between 2 and ${MAX_SLOTS} items.`
  }

  const money = (value: string) => /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) > 0 && Number(value) <= 9999999
  if (!money(draft.price)) errors.price = 'Enter a price above ₹0.'
  if (draft.compareAtPrice.trim() && (!money(draft.compareAtPrice) || Number(draft.compareAtPrice) < Number(draft.price))) {
    errors.compareAtPrice = 'Compare-at price must be at least the selling price.'
  }

  if (draft.source === 'combo_family') {
    if (!/^[A-Z0-9_-]{2,32}$/i.test(draft.styleCode.trim())) errors.styleCode = 'Choose a valid style tag.'
  } else {
    if (draft.slots.length !== draft.slotCount || draft.slots.some((slot, i) => slot.index !== i + 1 || slot.choices.length === 0)) {
      errors.slots = 'Add colour choices to every slot.'
    }
    draft.slots.forEach((slot, slotIndex) => {
      const seen = new Set<string>()
      slot.choices.forEach((choice, choiceIndex) => {
        const field = `slots.${slotIndex}.choices.${choiceIndex}`
        if (!choice.color.trim() || choice.color.length > 80 || choice.color.includes('|') || choice.color.includes('\n')) {
          errors[`${field}.color`] = 'Choose a colour name.'
        }
        const handle = choice.handle.trim().toLowerCase()
        if (!/^[a-z0-9][a-z0-9-]*$/.test(handle) || handle.length > 255 || seen.has(handle)) {
          errors[`${field}.handle`] = seen.has(handle) ? 'Colour already added to this slot.' : 'Choose a valid product.'
        }
        seen.add(handle)
      })
    })
  }

  return { valid: Object.keys(errors).length === 0, errors }
}
