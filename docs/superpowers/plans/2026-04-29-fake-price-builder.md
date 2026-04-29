# Plan: Fake Price Builder (Pre-Launch Display Prices)

**Goal:** Add a "Fake Price" tab/step in the existing Next.js tool that lets users define display-only `base_price` (selling) and `compare_at_price` (slashed MRP) per product, then generates the Liquid tag-override snippet and a `product_mappings` string that plugs into the 5 existing liquid files — without writing anything to Shopify.

**Architecture:** New wizard step inserted between StepValidate and StepUploadShopify, plus a standalone "Fake Price" tab (not gated behind an upload). Output is copy-paste Liquid code — no Shopify writes.

**Tech Stack:** Next.js App Router, TypeScript, React, Tailwind CSS (existing wizard pattern)

---

## What the liquid files do (key insight)

| File | Mechanism |
|------|-----------|
| `product-card.liquid` | `product_mappings` string: `CATEGORY\|NAME\|MRP_CENTS\|SELL_CENTS`. Matches product.title + price. Shows `selling-price` + slashed `compare-at-price`. |
| `price-list.liquid` | Same `product_mappings` string + tag-based `override_active` fallback. Used on PDP, quick view, line items. |
| `product-info.liquid` | PDP breadcrumbs + renders `price-list.liquid`. No price logic of its own. |
| `sidecart-strickthrough-price.liquid` | JS `discountedProductData` array: `{category, name, originalPrice, discountedPrice, discount}`. MutationObserver on GoKwik shadow DOM. |
| `Fittora-homepage-price-update.liquid` | JS `winterWearConfig` array + `discountedProductData` already in scope. Roundel price update. |

**Key constraint:** `product-card.liquid` matches on **both** `product.title contains NAME` **and** `product.price == SELL_CENTS`. If price doesn't match, no override. So `base_price` in Excel must equal `SELL_CENTS / 100`.

---

## Files

- **CREATE:** `web/app/fake-price/page.tsx` — Standalone page with the builder UI
- **CREATE:** `web/lib/fake-price-generator.ts` — Logic: build all 3 output snippets from input rows
- **CREATE:** `web/lib/__tests__/fake-price-generator.test.ts` — Unit tests
- **MODIFY:** `web/context/wizard.tsx` — Add `fakePrices` field to WizardState
- **MODIFY:** `web/components/steps/StepValidate.tsx` — Show "Set Fake Prices" CTA after validation
- **CREATE:** `web/components/FakePriceBuilder.tsx` — Editable table component (used in both wizard and standalone page)

---

## Tasks

### Task 1: Core generator logic

- [ ] Step 1: Create `web/lib/fake-price-generator.ts` with:

```typescript
export interface FakePriceRow {
  category: 'MEN' | 'WOMEN' | 'UNISEX'
  name: string           // product title as it appears in Shopify
  basePricePaise: number // selling price in paise (e.g. 69900 = ₹699)
  mrpPaise: number       // slashed MRP in paise (e.g. 79900 = ₹799)
}

export interface FakePriceSnippets {
  productMappingsLiquid: string  // for product-card.liquid and price-list.liquid
  sidecartJs: string             // for sidecart-strickthrough-price.liquid
  fittoraJs: string              // for Fittora-homepage-price-update.liquid
}

export function buildSnippets(rows: FakePriceRow[]): FakePriceSnippets
```

- [ ] Step 2: Implement `buildSnippets`:

```typescript
export function buildSnippets(rows: FakePriceRow[]): FakePriceSnippets {
  // product_mappings liquid string — one entry per row
  const mappingLines = rows.map(r =>
    `${r.category}|${r.name.toUpperCase()}|${r.mrpPaise}|${r.basePricePaise}`
  )
  const productMappingsLiquid =
    `{%- assign product_mappings = "\n` +
    mappingLines.map(l => l + ';').join('\n') +
    `\n" | split: ";" -%}`

  // discountedProductData JS array — for sidecart and slider
  const category = (r: FakePriceRow) => r.category === 'UNISEX' ? 'Unisex' : r.category === 'MEN' ? 'Men' : 'Women'
  const mrpRupees = (r: FakePriceRow) => (r.mrpPaise / 100).toFixed(0)
  const sellRupees = (r: FakePriceRow) => r.basePricePaise / 100
  const discountPct = (r: FakePriceRow) => Math.round((1 - r.basePricePaise / r.mrpPaise) * 100)

  const sidecartEntries = rows.map(r =>
    `  { category: '${category(r)}', name: '${r.name.toUpperCase()}', originalPrice: '${mrpRupees(r)}', discountedPrice: ${sellRupees(r)}, discount: '${discountPct(r)}%' }`
  )
  const sidecartJs = `const discountedProductData = [\n${sidecartEntries.join(',\n')}\n];`

  // winterWearConfig JS array — for Fittora homepage roundels
  const fittoraEntries = rows.map(r =>
    `  { keyword: '${r.name.toLowerCase()}', mrp: ${mrpRupees(r)}, prelaunch: ${sellRupees(r)} }`
  )
  const fittoraJs = `const winterWearConfig = [\n${fittoraEntries.join(',\n')}\n];`

  return { productMappingsLiquid, sidecartJs, fittoraJs }
}
```

- [ ] Step 3: Verify: `buildSnippets([{ category: 'WOMEN', name: 'AIRY LINEN PANT', basePricePaise: 69900, mrpPaise: 79900 }])` produces strings containing `WOMEN|AIRY LINEN PANT|79900|69900`

---

### Task 2: Unit tests

- [ ] Step 1: Create `web/lib/__tests__/fake-price-generator.test.ts`:

```typescript
import { buildSnippets, FakePriceRow } from '../fake-price-generator'

const rows: FakePriceRow[] = [
  { category: 'WOMEN', name: 'Airy Linen Pant', basePricePaise: 69900, mrpPaise: 79900 },
  { category: 'MEN',   name: 'Cotton Shirt',    basePricePaise: 129900, mrpPaise: 149900 },
  { category: 'UNISEX', name: 'Tote Bag',       basePricePaise: 49900, mrpPaise: 99900 },
]

test('productMappingsLiquid contains WOMEN|AIRY LINEN PANT|79900|69900', () => {
  const { productMappingsLiquid } = buildSnippets(rows)
  expect(productMappingsLiquid).toContain('WOMEN|AIRY LINEN PANT|79900|69900')
})

test('sidecartJs discount percentage is correct', () => {
  const { sidecartJs } = buildSnippets(rows)
  expect(sidecartJs).toContain("discount: '12%'")   // (79900-69900)/79900 ≈ 12%
})

test('fittoraJs contains lowercase keyword', () => {
  const { fittoraJs } = buildSnippets(rows)
  expect(fittoraJs).toContain("keyword: 'airy linen pant'")
})

test('UNISEX category maps to Unisex in sidecartJs', () => {
  const { sidecartJs } = buildSnippets(rows)
  expect(sidecartJs).toContain("category: 'Unisex'")
})
```

- [ ] Step 2: Run `cd web && npx jest fake-price-generator` — all 4 tests pass

---

### Task 3: FakePriceBuilder component

- [ ] Step 1: Create `web/components/FakePriceBuilder.tsx`:

```typescript
'use client'
import { useState, useCallback } from 'react'
import { FakePriceRow, buildSnippets } from '@/lib/fake-price-generator'

interface Props {
  initialRows?: FakePriceRow[]
}

export default function FakePriceBuilder({ initialRows = [] }: Props) {
  const [rows, setRows] = useState<FakePriceRow[]>(initialRows)
  const [copied, setCopied] = useState<string | null>(null)

  const addRow = () =>
    setRows(r => [...r, { category: 'WOMEN', name: '', basePricePaise: 0, mrpPaise: 0 }])

  const updateRow = useCallback((idx: number, field: keyof FakePriceRow, value: string) => {
    setRows(prev => prev.map((r, i) => {
      if (i !== idx) return r
      if (field === 'category') return { ...r, category: value as FakePriceRow['category'] }
      if (field === 'name') return { ...r, name: value }
      const numVal = Math.round(parseFloat(value) * 100)  // rupees → paise
      return { ...r, [field]: isNaN(numVal) ? 0 : numVal }
    }))
  }, [])

  const removeRow = (idx: number) => setRows(prev => prev.filter((_, i) => i !== idx))

  const snippets = rows.length > 0 ? buildSnippets(rows) : null

  const copy = (key: string, text: string) => {
    navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(null), 2000)
  }

  return (
    <div className="space-y-6">
      {/* Editable table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-stone-100 text-left">
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Product Name (as in Shopify)</th>
              <th className="px-3 py-2 font-medium">Base Price ₹ (selling)</th>
              <th className="px-3 py-2 font-medium">MRP ₹ (slashed)</th>
              <th className="px-3 py-2 font-medium">Discount</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const disc = row.mrpPaise > 0
                ? Math.round((1 - row.basePricePaise / row.mrpPaise) * 100)
                : 0
              return (
                <tr key={idx} className="border-b border-stone-200">
                  <td className="px-2 py-1">
                    <select
                      value={row.category}
                      onChange={e => updateRow(idx, 'category', e.target.value)}
                      className="border rounded px-1 py-0.5 text-xs"
                    >
                      <option>WOMEN</option>
                      <option>MEN</option>
                      <option>UNISEX</option>
                    </select>
                  </td>
                  <td className="px-2 py-1">
                    <input
                      value={row.name}
                      onChange={e => updateRow(idx, 'name', e.target.value)}
                      placeholder="Airy Linen Pant"
                      className="border rounded px-2 py-0.5 w-full text-xs"
                    />
                  </td>
                  <td className="px-2 py-1">
                    <input
                      type="number"
                      value={row.basePricePaise / 100 || ''}
                      onChange={e => updateRow(idx, 'basePricePaise', e.target.value)}
                      placeholder="699"
                      className="border rounded px-2 py-0.5 w-24 text-xs"
                    />
                  </td>
                  <td className="px-2 py-1">
                    <input
                      type="number"
                      value={row.mrpPaise / 100 || ''}
                      onChange={e => updateRow(idx, 'mrpPaise', e.target.value)}
                      placeholder="799"
                      className="border rounded px-2 py-0.5 w-24 text-xs"
                    />
                  </td>
                  <td className="px-2 py-1 text-stone-500 text-xs">{disc > 0 ? `${disc}% off` : '—'}</td>
                  <td className="px-2 py-1">
                    <button onClick={() => removeRow(idx)} className="text-red-400 hover:text-red-600 text-xs">✕</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <button
          onClick={addRow}
          className="mt-2 text-xs text-stone-500 hover:text-stone-800 border border-dashed border-stone-300 rounded px-3 py-1"
        >
          + Add row
        </button>
      </div>

      {/* Output snippets */}
      {snippets && (
        <div className="space-y-4">
          {[
            { key: 'mappings', label: 'product-card.liquid + price-list.liquid — paste into product_mappings', code: snippets.productMappingsLiquid },
            { key: 'sidecart', label: 'sidecart-strickthrough-price.liquid — replace discountedProductData', code: snippets.sidecartJs },
            { key: 'fittora',  label: 'Fittora-homepage-price-update.liquid — replace winterWearConfig', code: snippets.fittoraJs },
          ].map(({ key, label, code }) => (
            <div key={key} className="border border-stone-200 rounded">
              <div className="flex justify-between items-center px-3 py-2 bg-stone-50 border-b border-stone-200">
                <span className="text-xs font-medium text-stone-600">{label}</span>
                <button
                  onClick={() => copy(key, code)}
                  className="text-xs px-2 py-0.5 bg-stone-700 text-white rounded hover:bg-stone-900"
                >
                  {copied === key ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <pre className="p-3 text-xs overflow-x-auto whitespace-pre-wrap text-stone-700">{code}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
```

- [ ] Step 2: Verify TypeScript compiles: `cd web && npx tsc --noEmit`

---

### Task 4: Standalone page

- [ ] Step 1: Create `web/app/fake-price/page.tsx`:

```typescript
import FakePriceBuilder from '@/components/FakePriceBuilder'

export default function FakePricePage() {
  return (
    <main className="max-w-5xl mx-auto px-4 py-8">
      <h1 className="text-xl font-semibold text-stone-800 mb-2">Fake Price Builder</h1>
      <p className="text-sm text-stone-500 mb-6">
        Display-only prices for pre-launch. Enter product names exactly as they appear in Shopify.
        Base price = selling price (what customer pays). MRP = slashed strikethrough price.
        Nothing writes to Shopify — copy the snippets into the relevant liquid files.
      </p>
      <FakePriceBuilder />
    </main>
  )
}
```

- [ ] Step 2: Start dev server: `cd web && npm run dev`
- [ ] Step 3: Open `http://localhost:3000/fake-price` in browser
- [ ] Step 4: Add a test row: Category=WOMEN, Name=Airy Linen Pant, Base=699, MRP=799
- [ ] Step 5: Verify 3 snippet blocks appear, copy button works, discount shows "12% off"

---

### Task 5: Link it from the main nav / wizard

- [ ] Step 1: Locate the main nav component. Run: `grep -r "StepUpload\|nav\|header" web/components --include="*.tsx" -l`
- [ ] Step 2: Open that file and add a link:
  ```tsx
  <a href="/fake-price" className="text-sm text-stone-500 hover:text-stone-800">
    Fake Prices
  </a>
  ```
  Add it next to any existing nav links, before the main wizard area.
- [ ] Step 3: Verify the link appears in the browser at `localhost:3000`

---

### Task 6: Pre-populate from validated rows (optional enhancement)

**Only build this if Step 4 is working and there is time.**

- [ ] Step 1: In `web/context/wizard.tsx`, add to `WizardState`:
  ```typescript
  fakePrices: import('@/lib/fake-price-generator').FakePriceRow[]
  ```
  And to `initial`:
  ```typescript
  fakePrices: [],
  ```
  And a new action:
  ```typescript
  | { type: 'SET_FAKE_PRICES'; rows: import('@/lib/fake-price-generator').FakePriceRow[] }
  ```
  And reducer case:
  ```typescript
  case 'SET_FAKE_PRICES':
    return { ...state, fakePrices: action.rows }
  ```

- [ ] Step 2: In `web/components/steps/StepValidate.tsx`, after the validation success message, add:
  ```tsx
  <a href="/fake-price" className="inline-block mt-3 text-xs text-stone-500 underline hover:text-stone-800">
    Set display prices for pre-launch →
  </a>
  ```
  (Just a link — no state pre-population needed for MVP)

- [ ] Step 3: Verify link renders correctly in StepValidate after a successful parse

---

## Notes

- **Price matching in liquid:** `product_mappings` uses `product.price == map_sell` to match. So `basePricePaise` must equal the actual variant price in Shopify in paise. If the product hasn't been uploaded yet, the user should set the prices to match what they'll upload.
- **Sidecart discount % rounding:** The existing liquid uses `parseInt(data.discount, 10)` to back-calculate originalPrice from discountedPrice. Our generator computes this via `Math.round((1 - basePaise/mrpPaise)*100)`. Same result.
- **No Shopify writes anywhere in this plan.** Snippets are display-only, copy-paste into the Shopify theme editor.

---

## Execution path recommendation

**Inline batch** — Tasks 1→6 are tightly sequential (generator used by component, component used by page). Run in order, checkpoint after each task's verification step.
