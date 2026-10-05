import { cache } from 'react'
import { listTaxonomy } from '@/lib/product-taxonomy'
import { fetchProductMasterFamilies, fetchProductTaxonomyCounts } from '@/lib/product-master-data'
import { countsByField, taxonomyErrors, unmappedFamilies } from '@/lib/master-hub'

/**
 * The three Master Hub reads, memoised per request so the layout (nav badge) and the page
 * (boards) share one round of queries instead of reading the warehouse twice.
 */
export const loadMasterHub = cache(async () => {
  const [families, taxonomyCounts, taxonomy] = await Promise.all([
    fetchProductMasterFamilies(),
    fetchProductTaxonomyCounts(),
    listTaxonomy(),
  ])
  return { families, taxonomyCounts, taxonomy }
})

/** Same number the Error Portal tab shows: unused taxonomy values + product codes missing a dimension. */
export function masterHubErrorCount(d: Awaited<ReturnType<typeof loadMasterHub>>): number {
  return taxonomyErrors(d.taxonomy, countsByField(d.taxonomyCounts)).length + unmappedFamilies(d.families).length
}
