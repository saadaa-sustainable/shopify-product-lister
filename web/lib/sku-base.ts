// Base SKU = a variant SKU with the trailing size segment removed.
// e.g. "SDCFDBL_XS" -> "SDCFDBL", "SDCFDBL_2XL" -> "SDCFDBL".
export function baseSku(sku: string): string {
  return sku ? sku.replace(/[_-][^_-]+$/, '').trim() : ''
}
