import { foldQuery, matchesFolded } from './search/fuzzy'

/** A dropdown line as the search sees it: `hay` is folded text, `key` the folded product code. */
export interface Searchable { hay: string; key?: string }

/** Forgiving search, except for product codes: a typed code must start the line's own code, so SUZNS never offers SURNS. */
export function searchOptions<T extends Searchable>(options: readonly T[], query: string): T[] {
  const terms = foldQuery(query)
  if (!terms.length) return [...options]
  const isCode = terms.map(t => t.length >= 2 && options.some(o => o.key?.startsWith(t)))
  return options.filter(o => terms.every((t, i) => (isCode[i] ? !!o.key?.startsWith(t) : matchesFolded(o.hay, [t]))))
}
