// Forgiving library search (owner, 2 Nov 2026: "SAADAA SAGUN" found nothing because the campaign is
// "SAADAA Shagun"). Used by the Content Repository, Graphic Repository and Website Media searches.
//
// A query matches when EVERY word in it matches the text, where a word matches if:
//   1. it appears in the text after folding (case, accents, punctuation, and Hinglish spelling:
//      sh→s, kh→k, aa→a, ee→i, oo→u, w→v, ph→f …), or
//   2. a word in the text is within 1 typo (words of 5–8 letters) or 2 typos (9+ letters; never for
//      words with digits or under 5 letters, so codes like SDCP / SDAP stay exact),
//      comparing against the same-length start of that word so a half-typed word still matches.

const FOLDS: [RegExp, string][] = [
  [/([kgcjtdpb])h/g, '$1'], // kh gh ch jh th dh ph bh → k g c j t d p b
  [/sh/g, 's'], [/ph/g, 'f'], [/w/g, 'v'], [/z/g, 'j'], [/q/g, 'k'],
  [/ee|ii/g, 'i'], [/oo|uu/g, 'u'], [/(.)\1+/g, '$1'], // doubles: aa → a, ll → l
]

/** Lower-case, strip accents and punctuation, fold Hinglish spellings. */
export function foldText(text: string): string {
  let s = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ')
  for (const [re, to] of FOLDS) s = s.replace(re, to)
  return s.trim()
}

function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (cur[j] < best) best = cur[j]
    }
    if (best > max) return false
    prev = cur
  }
  return prev[b.length] <= max
}

function isSubsequence(t: string, w: string): boolean {
  let i = 0
  for (const ch of w) if (ch === t[i] && ++i === t.length) return true
  return false
}

/** Fold a query once; pass the result to matchesFolded for every row. */
export function foldQuery(query: string): string[] {
  return foldText(query).split(' ').filter(Boolean)
}

/** True when every folded query word matches the folded text (see the header). */
export function matchesFolded(foldedText: string, terms: readonly string[]): boolean {
  if (!terms.length) return true
  let words: string[] | null = null
  for (const term of terms) {
    if (foldedText.includes(term)) continue
    // Codes and short words (SDCP vs SDAP, C72) must match exactly; typos only in real words.
    const max = /\d/.test(term) ? 0 : term.length >= 9 ? 2 : term.length >= 5 ? 1 : 0
    words ??= foldedText.split(' ')
    // Short words typed without vowels (pnt → pant, krt → kurta): same first letter, letters in order.
    if (!max && term.length >= 3 && !/\d/.test(term) && words.some((w) => w[0] === term[0] && isSubsequence(term, w))) continue
    if (!max) return false
    if (!words.some((w) => withinEdits(term, w, max) || (w.length > term.length && withinEdits(term, w.slice(0, term.length), max)))) return false
  }
  return true
}

/** One-off convenience: does `text` match `query`? */
export function fuzzyMatch(text: string, query: string): boolean {
  return matchesFolded(foldText(text), foldQuery(query))
}

export interface Suggestion { label: string; kind: string; key?: string }

/** Best `limit` suggestions for a half-typed query: starts-with first, then word-start, contains, then typo matches. */
export function rankSuggestions<T extends Suggestion>(pool: readonly T[], query: string, limit = 8): T[] {
  const terms = foldQuery(query)
  if (!terms.length) return []
  const q = terms.join(' ')
  const scored: { s: number; t: T }[] = []
  const seen = new Set<string>()
  for (const t of pool) {
    const id = `${t.kind}|${t.label}`
    if (seen.has(id)) continue
    const f = foldText(t.label)
    const s = f.startsWith(q) ? 0 : f.includes(` ${q}`) ? 1 : f.includes(q) ? 2 : matchesFolded(f, terms) ? 3 : -1
    if (s < 0) continue
    seen.add(id)
    scored.push({ s, t })
  }
  return scored.sort((a, b) => a.s - b.s || a.t.label.length - b.t.label.length).slice(0, limit).map((x) => x.t)
}
