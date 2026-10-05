import {
  DIMENSION_TABS, countsByField, csvCell, familyImages, overviewItems, recordsToCsv, rowsToCsv, sizeRank,
  taxonomyErrors, taxonomyOverviewGroups, unmappedFamilies,
  type ProductMasterFamilyRow, type ProductMasterRow,
} from '../master-hub'
import type { TaxonomyRow } from '../product-taxonomy'

const variant = (over: Partial<ProductMasterRow>): ProductMasterRow => ({
  id: over.variant_sku ?? 'x', variant_sku: 'SDCP-BL_M', base_sku: 'SDCP', color_sku: 'SDCPBL',
  product_title: 'Women Blue Cotton Pant', product_type: 'Women Cotton Pant',
  product_url: 'https://shop/p/blue', image_url: 'https://cdn/blue.jpg', color: 'Blue', size: 'M',
  selling_price: 999, inventory: 10, variant_inventory: 3,
  category: 'Women Bottomwear', cat_nom: 'WBW', sub_category: 'Pant', sub_cat_nom: 'PAN',
  fabric: 'Cotton', fabric_nom: 'COT', fit: 'Regular Fit', fit_nom: 'RGL',
  shopify_status: 'ACTIVE', shopify_product_id: null, shopify_variant_id: null, tags: null,
  is_active: true, created_at: null, updated_at: null,
  ...over,
})

const family = (over: Partial<ProductMasterFamilyRow>): ProductMasterFamilyRow => ({
  base_sku: 'SDCP', title: 'Women Blue Cotton Pant', product_type: 'Women Cotton Pant',
  category: 'Women Bottomwear', cat_nom: 'WBW', sub_category: 'Pant', sub_cat_nom: 'PAN',
  fabric: 'Cotton', fabric_nom: 'COT', fit: 'Regular Fit', fit_nom: 'RGL', status: 'ACTIVE',
  variants: 8, colors: 1, price_min: 999, price_max: 999, is_working: true, working_variants: 8,
  working_sub_mapped: 8, working_fabric_mapped: 8, working_fit_mapped: 8,
  has_sub_category: true, has_fabric: true, has_fit: true, search_text: 'sdcp', source_updated_at: null,
  ...over,
})

const value = (over: Partial<TaxonomyRow>): TaxonomyRow => ({
  row_id: 1, kind: 'fabric', label: 'Cotton', code: 'COT', is_active: true,
  added_by: null, added_reason: null, deactivated_by: null, deactivated_reason: null,
  deactivated_at: null, updated_at: null,
  ...over,
})

describe('overviewItems', () => {
  it('folds variants into one card per colour product, cheapest price, sizes appended', () => {
    const items = overviewItems([
      variant({ variant_sku: 'SDCP-BL_M', size: 'M', selling_price: 999 }),
      variant({ variant_sku: 'SDCP-BL_L', size: 'L', selling_price: 899 }),
      variant({ variant_sku: 'SDCP-WH_M', size: 'M', color_sku: 'SDCPWH', product_url: 'https://shop/p/white', product_title: 'Women White Cotton Pant', color: 'White' }),
    ])
    expect(items.map(i => i.title)).toEqual(['Women Blue Cotton Pant', 'Women White Cotton Pant'])
    expect(items[0].price).toBe(899)
    expect(items[0].sizes.map(s => s.sku)).toEqual(['SDCP-BL_M', 'SDCP-BL_L'])
  })
})

describe('taxonomyOverviewGroups', () => {
  it('groups by product code, counts colours, keeps the price range and the highest-inventory image', () => {
    const groups = taxonomyOverviewGroups([
      variant({ variant_sku: 'SDCP-BL_M', inventory: 2, image_url: 'https://cdn/blue.jpg', selling_price: 999 }),
      variant({ variant_sku: 'SDCP-WH_M', color_sku: 'SDCPWH', product_url: 'https://shop/p/white', inventory: 40, image_url: 'https://cdn/white.jpg', selling_price: 1299 }),
      variant({ variant_sku: 'SDCSP-BL_M', base_sku: 'SDCSP', color_sku: 'SDCSPBL', product_url: 'https://shop/p/sp', product_type: 'Women Cotton Straight Pant' }),
    ])
    expect(groups.map(g => g.code)).toEqual(['SDCP', 'SDCSP'])
    expect(groups[0]).toMatchObject({ colors: 2, variants: 2, priceMin: 999, priceMax: 1299, imageUrl: 'https://cdn/white.jpg' })
    expect(groups[0].items).toHaveLength(2)
  })
})

describe('Error Portal derivations', () => {
  it('flags active Shopify-linked values with zero mapped products, ignores workflow-only kinds and retired values', () => {
    const counts = countsByField([{ kind: 'fabric', label: 'Cotton', product_count: 12 }])
    const errors = taxonomyErrors([
      value({ row_id: 1, kind: 'fabric', label: 'Cotton' }),
      value({ row_id: 2, kind: 'fabric', label: 'Hemp', code: 'HMP' }),
      value({ row_id: 3, kind: 'fabric', label: 'Old', code: 'OLD', is_active: false }),
      value({ row_id: 4, kind: 'core_theme', label: 'Unboxing', code: 'UNB' }),
      value({ row_id: 5, kind: 'master_category', label: 'Women Topwear', code: 'WTW' }),
    ], counts)
    expect(errors.map(e => e.value.label)).toEqual(['Hemp'])
    expect(errors[0].kindTitle).toBe('Fabric Focused')
  })

  it('lists working families missing a dimension, worst first, and skips archived ones', () => {
    const out = unmappedFamilies([
      family({ base_sku: 'SDZZ', has_fabric: false }),
      family({ base_sku: 'SDAA', has_sub_category: false, has_fit: false }),
      family({ base_sku: 'SDXX', has_fabric: false, is_working: false }),
      family({ base_sku: 'SDOK' }),
    ])
    expect(out.map(f => [f.base_sku, f.missing.join('+')])).toEqual([
      ['SDAA', 'Sub Category+Fit'],
      ['SDZZ', 'Fabric'],
    ])
  })
})

describe('csv', () => {
  it('quotes, escapes, neutralises spreadsheet formulas and leads with a BOM', () => {
    expect(csvCell('a "b"')).toBe('"a ""b"""')
    expect(csvCell('=SUM(A1)')).toBe('"\'=SUM(A1)"')
    expect(csvCell(null)).toBe('""')
    const csv = recordsToCsv([{ key: 'code', label: 'Code' }, { key: 'n', label: 'N' }], [{ code: 'KUR', n: 2 }])
    expect(csv).toBe('﻿"Code","N"\r\n"KUR","2"')
  })

  it('takes columns from the union of row keys in first-seen order', () => {
    expect(rowsToCsv([{ a: 1 }, { b: 2, a: 3 }])).toBe('﻿"a","b"\r\n"1",""\r\n"3","2"')
  })
})

describe('DIMENSION_TABS', () => {
  // User rule 2026-09-02: the Lister shows only the axes that describe products
  // and feed tag abbreviations. Core Theme / Visual Format are DAM-only.
  it('carries only product-facing axes — no video-workflow vocabularies', () => {
    expect(DIMENSION_TABS.map(d => d.kind)).toEqual(['sub_category', 'fabric', 'fit', 'master_category'])
  })
})

describe('sizeRank', () => {
  it('orders garment sizes and pushes unknown sizes last', () => {
    expect(['XL', 'S', 'Free', 'M'].sort((a, b) => sizeRank(a) - sizeRank(b))).toEqual(['S', 'M', 'XL', 'Free'])
  })
})

describe('familyImages', () => {
  it('one photo per colour product, active colours first, capped at four, drafts with no photo absent', () => {
    const rows = [
      variant({ variant_sku: 'SDCP-BL_M', product_url: 'u/blue', image_url: 'https://cdn/blue.jpg', shopify_status: 'DRAFT' }),
      variant({ variant_sku: 'SDCP-BL_L', product_url: 'u/blue', image_url: 'https://cdn/blue.jpg', shopify_status: 'DRAFT' }),
      ...['GR', 'PK', 'RD', 'YL'].map(c => variant({ variant_sku: `SDCP-${c}_M`, product_url: `u/${c}`, image_url: `https://cdn/${c}.jpg` })),
      variant({ variant_sku: 'SDGB-X_M', base_sku: 'SDGB', product_url: 'u/x', image_url: null }),
      variant({ variant_sku: 'LONE', base_sku: null, product_url: 'u/lone', image_url: ' https://cdn/lone.jpg ' }),
    ]
    expect(familyImages(rows)).toEqual({
      SDCP: ['https://cdn/GR.jpg', 'https://cdn/PK.jpg', 'https://cdn/RD.jpg', 'https://cdn/YL.jpg'],
      LONE: ['https://cdn/lone.jpg'],
    })
  })
})
