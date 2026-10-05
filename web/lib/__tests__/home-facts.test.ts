import { homeFacts, toolFact } from '../home-facts'
import type { ProductMasterFamilyRow } from '../master-hub'
import type { UploadRun } from '../upload-history'
import type { LaunchRun } from '../color-launch-history'

const fam = (over: Partial<ProductMasterFamilyRow>): ProductMasterFamilyRow => ({
  base_sku: 'X', title: null, product_type: null, category: null, cat_nom: null, sub_category: null, sub_cat_nom: null,
  fabric: null, fabric_nom: null, fit: null, fit_nom: null, status: 'ACTIVE', variants: 4, colors: 2, price_min: null, price_max: null,
  is_working: true, working_variants: 4, working_sub_mapped: 4, working_fabric_mapped: 2, working_fit_mapped: 0,
  has_sub_category: true, has_fabric: true, has_fit: false, search_text: '', source_updated_at: null, ...over,
})
const upload = (ts: string, created: number, rows: number): UploadRun =>
  ({ id: ts, ts, user: 'u', filename: 'a.xlsx', rows, created, partial: 0, failed: rows - created, products: [], families: [] })
const launch = (ts: string, activated = false): LaunchRun => ({
  id: ts, ts, user: 'u', family: 'SDVSK', colors: [], sources: [], skippedSameFamily: 0,
  created: [{ id: '1', title: 't', handle: 'h', color: 'c', sourceId: 's' }], familyUpdated: [], success: 1, failed: 0, errors: [],
  ...(activated ? { activatedAt: ts } : {}),
})

describe('homeFacts', () => {
  const now = Date.parse('2026-10-05T06:00:00Z')

  it('derives catalogue numbers from the working families only', () => {
    const f = homeFacts([fam({}), fam({ base_sku: 'Y', has_fit: true, working_fit_mapped: 4 }), fam({ is_working: false, working_variants: 99 })], null, null, now)
    expect(f.catalog).toMatchObject({ codes: 2, variants: 8, colourways: 4, missingTags: 1 })
    expect(f.catalog!.coverage.map(c => c.pct)).toEqual([100, 50, 50])
  })

  it('drops a source that failed instead of inventing numbers', () => {
    const f = homeFacts(null, null, null, now)
    expect(f).toEqual({ catalog: null, uploads: null, launches: null })
    expect(toolFact('dashboard', f, now)).toBeUndefined()
  })

  it('picks the newest upload and counts this month launches and drafts', () => {
    const f = homeFacts(null, [upload('2026-09-01T00:00:00Z', 5, 5), upload('2026-09-22T05:00:00Z', 30, 33)],
      [launch('2026-10-02T00:00:00Z'), launch('2026-09-15T00:00:00Z', true)], now)
    expect(toolFact('dashboard', f, now)).toMatch(/^Last: 30 of 33 created, 22 Sep/)
    expect(toolFact('color-launch', f, now)).toBe('1 launch in October')
    expect(f.launches!.drafts).toBe(1)
  })
})
