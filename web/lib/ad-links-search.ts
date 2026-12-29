import { foldQuery, foldText, matchesFolded } from './search/fuzzy'

const MEN = foldText('men'), WOMEN = foldText('women')

/** A dropdown line as the search sees it: `hay` is folded text, `key` the folded product code, or codes with a space between. */
export interface Searchable { hay: string; key?: string }

/** Forgiving search, except for product codes: a typed code must start the line's own code, so SUZNS never offers SURNS.
 *  "men" means Men only, although the word is also inside "women". */
export function searchOptions<T extends Searchable>(options: readonly T[], query: string): T[] {
  const terms = foldQuery(query)
  if (!terms.length) return [...options]
  const starts = (o: T, t: string) => !!o.key?.split(' ').some(k => k.startsWith(t))
  const isCode = terms.map(t => t.length >= 2 && options.some(o => starts(o, t)))
  const menOnly = terms.includes(MEN) && !terms.includes(WOMEN)
  return options.filter(o => !(menOnly && o.hay.split(' ').includes(WOMEN)) && terms.every((t, i) => (isCode[i] ? starts(o, t) : matchesFolded(o.hay, [t]))))
}
