/**
 * The home page's product grid is a set of "Pill Toggle Menu" sections in templates/index.json.
 * Each pill block holds a comma-separated tag list; putting a style code in that list is what
 * puts the drop on the home page, so it belongs to the same launch checklist as price and template.
 *
 * Tag entry format: Tag:BadgeText:BgColor:TextColor:MaxProducts — colours may be blank, so
 * "SDCES:NEW:::1" is valid and means "badge it NEW, show one card". The engine sorts each tag's
 * candidates highest-total-stock-first, so a cap of 1 is exactly the highest-inventory colour.
 */

export const INDEX_TEMPLATE = 'templates/index.json'
export const PILL_SECTION_TYPES = ['dynamic-pill-menu', 'dynamic-pill-menu-two']

export type Gender = 'women' | 'men'
export type Part = 'top' | 'bottom'

export interface Pill {
  sectionId: string
  sectionType: string
  sectionDisabled: boolean
  blockId: string
  title: string
  /** Which gender toggle this pill shows under. Gendered pills exist twice, one per view. */
  gender: Gender | 'both'
  showAll: boolean
  tags: string
  /** Style codes currently in this pill's tag list, in display order. */
  codes: string[]
}

interface RawBlock { type?: string; settings?: Record<string, unknown> }
interface RawSection { type?: string; disabled?: boolean; blocks?: Record<string, RawBlock>; block_order?: string[] }
export interface IndexDoc { sections: Record<string, RawSection>; order?: string[] }

/** templates/index.json ships with a leading /* ... *\/ banner that JSON.parse chokes on. */
export function splitIndex(raw: string): { banner: string; doc: IndexDoc } {
  const m = /^\s*\/\*[\s\S]*?\*\/\s*/.exec(raw)
  const banner = m ? m[0] : ''
  return { banner, doc: JSON.parse(raw.slice(banner.length)) as IndexDoc }
}

export function joinIndex(banner: string, doc: IndexDoc): string {
  return banner + JSON.stringify(doc, null, 2) + '\n'
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')

/** "SDCES:NEW:::1" -> "SDCES". Entries are comma separated and often carry stray spaces. */
export const entryTag = (entry: string) => entry.split(':')[0].trim().toUpperCase()

export const splitTags = (tags: string) => tags.split(',').filter(e => entryTag(e) !== '')

export function listPills(doc: IndexDoc): Pill[] {
  const out: Pill[] = []
  for (const [sectionId, section] of Object.entries(doc.sections ?? {})) {
    if (!PILL_SECTION_TYPES.includes(section.type ?? '')) continue
    for (const blockId of section.block_order ?? Object.keys(section.blocks ?? {})) {
      const b = section.blocks?.[blockId]
      if (!b || b.type !== 'pill') continue
      const s = b.settings ?? {}
      const inWomen = s.show_in_women !== false
      const inMen = s.show_in_men !== false
      const tags = String(s.tags ?? '')
      out.push({
        sectionId,
        sectionType: section.type ?? '',
        sectionDisabled: section.disabled === true,
        blockId,
        title: String(s.title ?? ''),
        gender: inWomen && inMen ? 'both' : inWomen ? 'women' : 'men',
        showAll: s.show_all === true,
        tags,
        codes: splitTags(tags).map(entryTag),
      })
    }
  }
  return out
}

/**
 * Which pills a style code belongs in.
 *
 * Four pills name their gender and part outright ("Women Topwear"); the rest are duplicated per
 * gender view ("Top Wear", "Bottom Wear", "New Arrival") and take their gender from the view
 * flags. Best Sellers is driven by a curated collection tag and is never touched.
 */
export function targetPills(pills: Pill[], gender: Gender, part: Part): Pill[] {
  const wantExplicit = norm(`${gender} ${part}wear`)          // womentopwear / menbottomwear
  const wantGeneric = norm(part === 'top' ? 'Top Wear' : 'Bottom Wear')
  return pills.filter(p => {
    if (p.sectionDisabled) return false
    const t = norm(p.title)
    if (t === wantExplicit) return true
    if ((t === wantGeneric || t === 'newarrival') && (p.gender === gender || p.gender === 'both')) return true
    return false
  })
}

/** A pill that expands every product per tag needs the code capped, or all its colours land. */
export function entryFor(code: string, pill: Pill, badge = 'NEW'): string {
  return pill.showAll ? `${code}:${badge}:::1` : `${code}:${badge}`
}

/** Prepends the code to each target pill it is not already in. Returns the pills changed. */
export function addCode(doc: IndexDoc, code: string, targets: Pill[], badge = 'NEW'): Pill[] {
  const upper = code.trim().toUpperCase()
  const changed: Pill[] = []
  for (const pill of targets) {
    if (pill.codes.includes(upper)) continue
    const settings = doc.sections[pill.sectionId]?.blocks?.[pill.blockId]?.settings
    if (!settings) continue
    settings.tags = `${entryFor(upper, pill, badge)},${pill.tags}`
    changed.push(pill)
  }
  return changed
}

/** Strips the code from every pill in every pill section, disabled ones included. */
export function removeCode(doc: IndexDoc, code: string): Pill[] {
  const upper = code.trim().toUpperCase()
  const changed: Pill[] = []
  for (const pill of listPills(doc)) {
    if (!pill.codes.includes(upper)) continue
    const settings = doc.sections[pill.sectionId]?.blocks?.[pill.blockId]?.settings
    if (!settings) continue
    settings.tags = splitTags(pill.tags).filter(e => entryTag(e) !== upper).join(',')
    changed.push(pill)
  }
  return changed
}

/** Reads gender and garment part off a product's own tags — the same tags merchandising sets. */
export function classify(tags: string[]): { gender: Gender | null; part: Part | null } {
  const set = new Set(tags.map(norm))
  const gender: Gender | null = set.has('women') ? 'women' : set.has('men') ? 'men' : null
  const part: Part | null =
    [...set].some(t => t.endsWith('topwear')) ? 'top'
    : [...set].some(t => t.endsWith('bottomwear')) ? 'bottom'
    : null
  return { gender, part }
}
