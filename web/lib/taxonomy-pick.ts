export interface TaxonomyNode { id: string; name: string; fullName: string }

const CLOTHING = 'Apparel & Accessories > Clothing'
// SAADAA sells adult everyday clothing. Shopify's search ranked "Baby & Children's > Tunics",
// "Baby & Children's > T-Shirts" and "Sports Fan Accessories > T-Shirts" first.
const NOT_OURS = /baby|children|maternity|activewear|costume/i

/** Best Shopify taxonomy hit for a category label: adult clothing only, exact name first. */
export function pickTaxonomyNode(nodes: TaxonomyNode[], search: string): TaxonomyNode | null {
  const ok = nodes.filter(n => n.fullName.startsWith(CLOTHING) && !NOT_OURS.test(n.fullName))
  const want = search.trim().toLowerCase()
  return ok.find(n => n.name.toLowerCase() === want) ?? ok[0] ?? null
}
