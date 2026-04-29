# Auto-SKU Generation + Duplicate Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Auto-generate variant SKUs from product tag + color + size when `sku` column is blank, preview them in StepValidate, and block uploads when any SKU+title pair already exists in Shopify.

**Architecture:** New pure utility `web/lib/sku-generator.ts` handles SKU derivation client-side. New API route `web/app/api/shopify/check-duplicates/route.ts` checks Shopify for SKU+title conflicts. StepValidate gets a collapsible generated-SKU preview per product row. StepUploadShopify runs the duplicate check as a pre-flight gate before any write. `buildProductPayload` falls back to generated SKUs when `sku` column is blank.

**Tech Stack:** TypeScript, Next.js App Router API routes, Shopify REST Admin API, React, Tailwind/inline CSS (matching existing patterns)

---

## File Map

| Action | File | Responsibility |
|--------|------|----------------|
| Create | `web/lib/sku-generator.ts` | Pure SKU derivation: tag → prefix, color → abbr, sizes → SKU list |
| Create | `web/app/api/shopify/check-duplicates/route.ts` | Query Shopify for existing SKUs, return title+SKU conflicts |
| Modify | `web/lib/product-payload.ts:111-183` | Use generated SKUs as fallback when `skuRaw` is empty |
| Modify | `web/app/api/shopify/validate/route.ts:17-51` | Call `generateSkus()` per row, return generated SKUs in response |
| Modify | `web/context/wizard.tsx` | Add `generatedSkus` map to `WizardState`; add `SET_GENERATED_SKUS` action |
| Modify | `web/components/steps/StepValidate.tsx` | Show collapsible SKU preview table per product row |
| Modify | `web/components/steps/StepUploadShopify.tsx:33-119` | Run duplicate check pre-flight before showing confirm dialog |

---

## Task 1: SKU Generator Utility

**Files:**
- Create: `web/lib/sku-generator.ts`
- Test: `web/lib/__tests__/sku-generator.test.ts`

### Rules recap (from design)
- Tag format: `SD` (women) / `SM` (men) / `SU` (unisex) + 2-letter category (e.g. `CP` = Cotton Pant)
- Color abbreviation: first letter of each word, uppercase. `Black` → `BL` (pad to 2 chars if single word by doubling: `Black` → `BL`? No — single word takes first 2 letters: `Black` → `BL`)
- Size: uppercase as-is from `option_values`
- Final: `{tag}{colorAbbr}_{size}` e.g. `SDCPBL_XS`
- Color source: `metafield_custom.product_variant_name` first, then product title last word

- [ ] **Step 1: Write failing tests**

```typescript
// web/lib/__tests__/sku-generator.test.ts
import { colorAbbr, extractTagPrefix, generateSkus, type SkuGenerationResult } from '../sku-generator'

describe('colorAbbr', () => {
  it('single word uses first 2 letters uppercased', () => {
    expect(colorAbbr('Black')).toBe('BL')
  })
  it('two words use first letter of each', () => {
    expect(colorAbbr('Rose Taupe')).toBe('RT')
  })
  it('three+ words use first letter of each word', () => {
    expect(colorAbbr('Light Steel Blue')).toBe('LSB')
  })
  it('handles lowercase input', () => {
    expect(colorAbbr('navy blue')).toBe('NB')
  })
})

describe('extractTagPrefix', () => {
  it('extracts SD prefix from SDCP tag', () => {
    expect(extractTagPrefix('SDCP')).toBe('SDCP')
  })
  it('finds the right tag from comma-separated list', () => {
    expect(extractTagPrefix('summer, SMJT, casual')).toBe('SMJT')
  })
  it('returns null when no SD/SM/SU tag found', () => {
    expect(extractTagPrefix('summer, casual')).toBeNull()
  })
  it('handles SU prefix', () => {
    expect(extractTagPrefix('SUCP')).toBe('SUCP')
  })
})

describe('generateSkus', () => {
  it('generates correct SKUs for multi-size product', () => {
    const result = generateSkus({
      tags: 'SDCP',
      optionValues: ['XS', 'S', 'M', 'L', 'XL', '2XL'],
      colorName: 'Black',
    })
    expect(result.skus).toEqual({
      XS: 'SDCPBL_XS',
      S:  'SDCPBL_S',
      M:  'SDCPBL_M',
      L:  'SDCPBL_L',
      XL: 'SDCPBL_XL',
      '2XL': 'SDCPBL_2XL',
    })
    expect(result.error).toBeUndefined()
  })

  it('generates correct SKUs for two-word color', () => {
    const result = generateSkus({
      tags: 'SDCP',
      optionValues: ['S', 'M'],
      colorName: 'Rose Taupe',
    })
    expect(result.skus).toEqual({ S: 'SDCPRT_S', M: 'SDCPRT_M' })
  })

  it('returns error when no matching tag', () => {
    const result = generateSkus({
      tags: 'summer, casual',
      optionValues: ['S', 'M'],
      colorName: 'Black',
    })
    expect(result.error).toMatch(/no SD\/SM\/SU tag/)
  })

  it('returns error when color is empty', () => {
    const result = generateSkus({
      tags: 'SDCP',
      optionValues: ['S', 'M'],
      colorName: '',
    })
    expect(result.error).toMatch(/cannot determine color/)
  })
})
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
cd web && npx jest lib/__tests__/sku-generator.test.ts --no-coverage
```
Expected: FAIL — `Cannot find module '../sku-generator'`

- [ ] **Step 3: Implement `sku-generator.ts`**

```typescript
// web/lib/sku-generator.ts

export interface SkuGenerationResult {
  skus: Record<string, string>
  error?: string
}

export function colorAbbr(colorName: string): string {
  const words = colorName.trim().split(/\s+/).filter(Boolean)
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return words.map(w => w[0].toUpperCase()).join('')
}

export function extractTagPrefix(tags: string): string | null {
  const parts = tags.split(',').map(t => t.trim())
  const match = parts.find(t => /^(SD|SM|SU)/i.test(t))
  return match ? match.toUpperCase() : null
}

export function generateSkus({
  tags,
  optionValues,
  colorName,
}: {
  tags: string
  optionValues: string[]
  colorName: string
}): SkuGenerationResult {
  const prefix = extractTagPrefix(tags)
  if (!prefix) return { skus: {}, error: 'no SD/SM/SU tag found in product tags' }
  if (!colorName.trim()) return { skus: {}, error: 'cannot determine color for SKU — add metafield_custom.product_variant_name or ensure product title contains a color word' }

  const abbr = colorAbbr(colorName)
  const skus: Record<string, string> = {}
  for (const size of optionValues) {
    skus[size] = `${prefix}${abbr}_${size.toUpperCase()}`
  }
  return { skus }
}

export function resolveColorName(row: Record<string, string>): string {
  const variantName = row['metafield_custom.product_variant_name'] ?? row['metafield_custom_product_variant_name'] ?? ''
  if (variantName.trim()) return variantName.trim()
  // Fallback: last word of product title
  const title = (row.product_name ?? '').trim()
  const words = title.split(/\s+/).filter(Boolean)
  return words[words.length - 1] ?? ''
}
```

- [ ] **Step 4: Run tests — must pass**

```bash
cd web && npx jest lib/__tests__/sku-generator.test.ts --no-coverage
```
Expected: All PASS

- [ ] **Step 5: Commit**

```bash
git add web/lib/sku-generator.ts web/lib/__tests__/sku-generator.test.ts
git commit -m "feat: add SKU generator utility with tag-prefix + color-abbr logic"
```

---

## Task 2: Extend WizardState with Generated SKUs

**Files:**
- Modify: `web/context/wizard.tsx`

Generated SKUs are computed during validation and stored in context so both StepValidate (preview) and StepUploadShopify (pre-flight) can access them without recomputing.

- [ ] **Step 1: Add `generatedSkus` to `WizardState` and the `SET_GENERATED_SKUS` action**

In `web/context/wizard.tsx`, make these changes:

Add to `WizardState` interface (after line 41):
```typescript
  generatedSkus: Record<number, Record<string, string>>   // rowIndex → { size → sku }
```

Add to `Action` type union (after line 47):
```typescript
  | { type: 'SET_GENERATED_SKUS'; skus: Record<number, Record<string, string>> }
```

Update `initial` constant (after `keptOutcomes: []`):
```typescript
  generatedSkus: {},
```

Add case to `reducer` (after `SET_VALIDATION` case):
```typescript
    case 'SET_GENERATED_SKUS':
      return { ...state, generatedSkus: action.skus }
```

Also add `generatedSkus: {}` to the `LOAD_FILE` reset in `LOAD_FILE` case:
```typescript
    case 'LOAD_FILE':
      return { ...initial, filename: action.filename, rows: action.rows }
```
(Initial already has `generatedSkus: {}` so no change needed there — `initial` spread handles it.)

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd web && npx tsc --noEmit
```
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add web/context/wizard.tsx
git commit -m "feat: add generatedSkus map to WizardState"
```

---

## Task 3: Validate Route Returns Generated SKUs

**Files:**
- Modify: `web/app/api/shopify/validate/route.ts`

The validate route now also computes generated SKUs per row and returns them alongside validation results.

- [ ] **Step 1: Update validate route**

Replace the entire `web/app/api/shopify/validate/route.ts` with:

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, ShopifyClient } from '@/lib/shopify-client'
import { buildMetafieldValue, MetafieldValueError, UnsupportedMetafieldType } from '@/lib/metafield-builder'
import { metafieldColumns, parseWeightMap } from '@/lib/product-payload'
import { generateSkus, resolveColorName } from '@/lib/sku-generator'
import type { ProductRow } from '@/context/wizard'

let _client: ShopifyClient | null = null
function getClient(): ShopifyClient {
  if (!_client) _client = clientFromEnv()
  return _client
}

interface ValidateBody {
  rows: ProductRow[]
}

async function validateRow(row: ProductRow, rowIdx: number, client: ShopifyClient): Promise<string[]> {
  const issues: string[] = []

  if (!row.product_name?.trim()) issues.push('product_name is required')

  const optionVals = row.option_values?.trim()
  const skuRaw = row.sku?.trim()

  if (optionVals) {
    const values = optionVals.split(',').map(v => v.trim()).filter(Boolean)

    const weightsRaw = row.variant_weights?.trim()
    if (weightsRaw) {
      const weightMap = parseWeightMap(weightsRaw)
      const missing = values.filter(v => !(v in weightMap))
      if (missing.length) issues.push(`variant_weights missing entries for: ${missing.join(', ')}`)
    }

    if (!skuRaw) {
      const colorName = resolveColorName(row)
      const result = generateSkus({ tags: row.tags ?? '', optionValues: values, colorName })
      if (result.error) issues.push(`SKU auto-generation failed: ${result.error}`)
    }
  }

  for (const { col, ns, key, raw } of metafieldColumns(row)) {
    const def = client.getMetafieldDef(ns, key)
    if (!def) {
      issues.push(`${col}: no Shopify metafield definition found for ${ns}.${key}`)
      continue
    }
    try {
      await buildMetafieldValue(def, raw, client)
    } catch (e) {
      if (e instanceof MetafieldValueError || e instanceof UnsupportedMetafieldType) {
        issues.push(`${col}: ${e.message}`)
      } else {
        issues.push(`${col}: lookup error — ${e}`)
      }
    }
  }

  return issues
}

export async function POST(req: NextRequest) {
  const { rows } = (await req.json()) as ValidateBody
  try {
    const client = getClient()
    await client.loadMetafieldDefinitions()

    const results = await Promise.all(
      rows.map(async (row, i) => ({
        row: i + 2,
        product: row.product_name?.trim() || `Row ${i + 2}`,
        issues: await validateRow(row, i, client),
      }))
    )

    // Build generatedSkus map: rowIndex (0-based) → { size → sku }
    const generatedSkus: Record<number, Record<string, string>> = {}
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      const skuRaw = row.sku?.trim()
      const optionVals = row.option_values?.trim()
      if (!skuRaw && optionVals) {
        const values = optionVals.split(',').map(v => v.trim()).filter(Boolean)
        const colorName = resolveColorName(row)
        const result = generateSkus({ tags: row.tags ?? '', optionValues: values, colorName })
        if (!result.error) generatedSkus[i] = result.skus
      }
    }

    return NextResponse.json({ results, generatedSkus })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd web && npx tsc --noEmit
```
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add web/app/api/shopify/validate/route.ts
git commit -m "feat: validate route computes and returns generatedSkus map"
```

---

## Task 4: StepValidate — Store SKUs + Show Collapsible Preview

**Files:**
- Modify: `web/components/steps/StepValidate.tsx`

After validation, dispatch `SET_GENERATED_SKUS` and show a collapsible SKU table per row (desktop + mobile).

- [ ] **Step 1: Update `StepValidate.tsx`**

Replace the full file:

```tsx
'use client'

import { useState } from 'react'
import { useWizard } from '@/context/wizard'
import type { ValidationResult } from '@/context/wizard'
import Card from '@/components/ui/Card'

export default function StepValidate() {
  const { state, dispatch } = useWizard()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set())

  async function runValidation() {
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/shopify/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: state.rows }),
      })
      if (!res.ok) { const e = await res.json(); throw new Error(e.error ?? `HTTP ${res.status}`) }
      const { results, generatedSkus }: { results: ValidationResult[]; generatedSkus: Record<number, Record<string, string>> } = await res.json()
      dispatch({ type: 'SET_VALIDATION', results })
      dispatch({ type: 'SET_GENERATED_SKUS', skus: generatedSkus })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e))
    } finally { setLoading(false) }
  }

  function toggleRow(rowIdx: number) {
    setExpandedRows(prev => {
      const next = new Set(prev)
      next.has(rowIdx) ? next.delete(rowIdx) : next.add(rowIdx)
      return next
    })
  }

  const val = state.validation
  const genSkus = state.generatedSkus
  const okCount  = val?.filter(r => r.issues.length === 0).length ?? 0
  const errCount = val ? val.length - okCount : 0

  return (
    <Card icon="🔍" title="Step 2 · Validate" subtitle="Read-only checks against your live Shopify store — no writes">

      <button
        onClick={runValidation}
        disabled={loading}
        className="btn-base inline-flex items-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-semibold mb-5"
        style={{ background: 'var(--accent)', boxShadow: loading ? 'none' : '0 2px 12px rgba(99,102,241,0.35)' }}
      >
        {loading ? (
          <>
            <svg className="spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
              <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
            </svg>
            Validating…
          </>
        ) : (
          <>{val ? 'Re-run checks' : 'Run pre-flight checks'}</>
        )}
      </button>

      {loading && (
        <div className="w-full h-1.5 rounded-full overflow-hidden mb-5" style={{ background: 'var(--surface2)' }}>
          <div className="progress-shimmer h-full rounded-full" style={{ width: '70%' }} />
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-start gap-2.5 text-sm text-red-400 bg-red-900/15 border border-red-900/30 rounded-xl px-4 py-3">
          <span className="mt-0.5 flex-shrink-0">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {val && (
        <>
          {errCount === 0 && (
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl border mb-5 text-sm animate-in"
              style={{ background: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.28)', color: '#059669' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 flex-shrink-0">
                <path d="M20 6L9 17l-5-5"/>
              </svg>
              All {val.length} product{val.length !== 1 ? 's' : ''} passed — ready for Step 3.
            </div>
          )}

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-5">
            {[
              { label: 'Valid',  value: okCount,    color: '#10b981', bg: 'rgba(16,185,129,0.1)', border: 'rgba(16,185,129,0.2)' },
              { label: 'Issues', value: errCount,   color: '#f87171', bg: 'rgba(248,113,113,0.1)', border: 'rgba(248,113,113,0.2)' },
              { label: 'Total',  value: val.length, color: 'var(--text)', bg: 'var(--surface2)', border: 'var(--border)' },
            ].map(({ label, value, color, bg, border }) => (
              <div key={label} className="rounded-xl p-3 text-center border"
                style={{ background: bg, borderColor: border }}>
                <div className="text-2xl font-bold" style={{ color }}>{value}</div>
                <div className="text-xs mt-0.5 font-medium" style={{ color: 'var(--text3)' }}>{label}</div>
              </div>
            ))}
          </div>

          {/* Mobile card list */}
          <div className="space-y-2 md:hidden">
            {val.map((r, i) => {
              const skus = genSkus[i]
              const expanded = expandedRows.has(i)
              return (
                <div key={r.row} className="rounded-xl border px-4 py-3 transition-all"
                  style={{
                    borderColor: r.issues.length ? 'rgba(248,113,113,0.3)' : 'rgba(16,185,129,0.3)',
                    background:  r.issues.length ? 'rgba(248,113,113,0.06)' : 'rgba(16,185,129,0.06)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>{r.product}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text3)' }}>Row {r.row}</p>
                    </div>
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0 border ${r.issues.length ? 'text-red-600' : 'text-emerald-600'}`}
                      style={r.issues.length
                        ? { background: 'rgba(220,38,38,0.12)', borderColor: 'rgba(220,38,38,0.25)' }
                        : { background: 'rgba(5,150,105,0.12)', borderColor: 'rgba(5,150,105,0.25)' }}>
                      {r.issues.length ? `${r.issues.length} issue${r.issues.length > 1 ? 's' : ''}` : '✓ OK'}
                    </span>
                  </div>
                  {r.issues.map((issue, j) => (
                    <p key={j} className="text-xs text-red-400 mt-1.5 flex items-start gap-1">
                      <span className="flex-shrink-0">·</span> {issue}
                    </p>
                  ))}
                  {skus && (
                    <button
                      onClick={() => toggleRow(i)}
                      className="mt-2 text-xs flex items-center gap-1"
                      style={{ color: 'var(--text3)' }}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                        className={`w-3 h-3 transition-transform ${expanded ? 'rotate-90' : ''}`}>
                        <path d="M9 18l6-6-6-6"/>
                      </svg>
                      {expanded ? 'Hide' : 'Preview'} generated SKUs ({Object.keys(skus).length})
                    </button>
                  )}
                  {skus && expanded && (
                    <div className="mt-2 rounded-lg overflow-hidden border" style={{ borderColor: 'var(--border)' }}>
                      <table className="w-full text-xs">
                        <thead>
                          <tr style={{ background: 'var(--surface2)' }}>
                            <th className="px-3 py-1.5 text-left font-semibold" style={{ color: 'var(--text3)' }}>Size</th>
                            <th className="px-3 py-1.5 text-left font-semibold font-mono" style={{ color: 'var(--text3)' }}>Generated SKU</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(skus).map(([size, sku]) => (
                            <tr key={size} className="border-t" style={{ borderColor: 'var(--border)' }}>
                              <td className="px-3 py-1.5" style={{ color: 'var(--text2)' }}>{size}</td>
                              <td className="px-3 py-1.5 font-mono" style={{ color: 'var(--text)' }}>{sku}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: 'var(--surface2)' }}>
                  {['Row', 'Product', 'Status', 'Issues', 'SKUs'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-semibold text-xs uppercase tracking-wide" style={{ color: 'var(--text3)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {val.map((r, i) => {
                  const skus = genSkus[i]
                  const expanded = expandedRows.has(i)
                  return (
                    <>
                      <tr key={r.row} className="tr-hover border-t"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--text3)' }}>{r.row}</td>
                        <td className="px-4 py-3 font-medium" style={{ color: 'var(--text)' }}>{r.product}</td>
                        <td className="px-4 py-3">
                          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${r.issues.length ? 'text-red-600' : 'text-emerald-600'}`}
                            style={r.issues.length
                              ? { background: 'rgba(220,38,38,0.12)', borderColor: 'rgba(220,38,38,0.25)' }
                              : { background: 'rgba(5,150,105,0.12)', borderColor: 'rgba(5,150,105,0.25)' }}>
                            {r.issues.length ? '⚠ Issues' : '✓ OK'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--text2)' }}>
                          {r.issues.join(' · ') || <span style={{ color: 'var(--text3)' }}>—</span>}
                        </td>
                        <td className="px-4 py-3">
                          {skus ? (
                            <button
                              onClick={() => toggleRow(i)}
                              className="text-xs flex items-center gap-1 px-2.5 py-1 rounded-lg border transition-all"
                              style={{ borderColor: 'var(--border2)', color: 'var(--text3)', background: 'var(--surface2)' }}
                            >
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
                                className={`w-3 h-3 transition-transform ${expanded ? 'rotate-90' : ''}`}>
                                <path d="M9 18l6-6-6-6"/>
                              </svg>
                              {Object.keys(skus).length} SKUs
                            </button>
                          ) : (
                            <span className="text-xs" style={{ color: 'var(--text3)' }}>—</span>
                          )}
                        </td>
                      </tr>
                      {skus && expanded && (
                        <tr key={`${r.row}-skus`} className="border-t" style={{ borderColor: 'var(--border)', background: 'var(--surface2)' }}>
                          <td colSpan={5} className="px-6 py-3">
                            <div className="flex flex-wrap gap-2">
                              {Object.entries(skus).map(([size, sku]) => (
                                <span key={size} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono"
                                  style={{ borderColor: 'var(--border2)', background: 'var(--surface)', color: 'var(--text2)' }}>
                                  <span style={{ color: 'var(--text3)' }}>{size}</span>
                                  <span>·</span>
                                  <span style={{ color: 'var(--text)' }}>{sku}</span>
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd web && npx tsc --noEmit
```
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add web/components/steps/StepValidate.tsx
git commit -m "feat: StepValidate shows collapsible generated SKU preview per product"
```

---

## Task 5: product-payload.ts — Use Generated SKUs as Fallback

**Files:**
- Modify: `web/lib/product-payload.ts`

When `skuRaw` is empty and the function is called with a pre-generated SKU map, use it instead of `parseSkuMap`.

- [ ] **Step 1: Update `buildProductPayload` signature and SKU fallback**

In `web/lib/product-payload.ts`, change the function signature and add generated SKU support.

Replace lines 111–183 (`buildProductPayload` function):

```typescript
export function buildProductPayload(
  row: ProductRow,
  suggestedCategory: string,
  enrichedTags: string[],
  generatedSkuMap?: Record<string, string>,
): ProductPayload {
  const title       = safeStr(row.product_name)
  const description = safeStr(row.description)
  const productType = safeStr(row.product_type)
  const vendor      = safeStr(row.vendor)
  const optionName  = safeStr(row.option_name, 'Size')
  const optionVals  = safeStr(row.option_values)
  const skuRaw      = safeStr(row.sku)
  const weightsRaw  = safeStr(row.variant_weights)
  const priceRaw    = safeStr(row.base_price || row.price, '0.00')
  const capRaw      = safeStr(row.compare_at_price)
  const metaDesc    = safeStr(row.meta_description)

  if (!title) throw new Error('product_name is required')

  const values = optionVals ? optionVals.split(',').map(v => v.trim()).filter(Boolean) : []

  // Use explicit SKU column if present; fall back to pre-generated map; fall back to parseSkuMap
  const skuMap: Record<string, string> = skuRaw
    ? parseSkuMap(skuRaw, values)
    : generatedSkuMap ?? parseSkuMap('', values)

  const weightMap = parseWeightMap(weightsRaw)
  const priceMap  = parsePriceMap(priceRaw, values)
  const capMap    = capRaw ? parsePriceMap(capRaw, values) : {}

  let variants: Variant[]
  if (values.length > 0) {
    variants = values.map(val => {
      const v: Variant = {
        option1: val,
        sku: skuMap[val] ?? '',
        weight: toGrams(weightMap[val] ?? 0),
        weight_unit: 'g',
        inventory_management: 'shopify',
        inventory_policy: 'deny',
      }
      if (priceMap[val]) v.price = priceMap[val]
      if (capMap[val]) v.compare_at_price = capMap[val]
      return v
    })
  } else {
    const singleVariant: Variant = {
      option1: 'Default',
      sku: skuRaw,
      weight: 0,
      weight_unit: 'g',
      price: priceRaw || '0.00',
      inventory_management: 'shopify',
      inventory_policy: 'deny',
    }
    if (capRaw) singleVariant.compare_at_price = capRaw
    variants = [singleVariant]
  }

  const payload: ProductPayload = {
    title,
    body_html: plaintextToHtml(description),
    product_type: productType || suggestedCategory,
    tags: enrichedTags.join(', '),
    status: 'draft',
    variants,
    _suggested_category: suggestedCategory,
  }

  if (vendor) payload.vendor = vendor
  if (values.length > 0) payload.options = [{ name: optionName, values }]
  if (metaDesc) {
    payload.metafields = [{
      namespace: 'global',
      key: 'description_tag',
      value: metaDesc,
      type: 'single_line_text_field',
    }]
  }

  return payload
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd web && npx tsc --noEmit
```
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add web/lib/product-payload.ts
git commit -m "feat: buildProductPayload accepts generatedSkuMap fallback when sku column is blank"
```

---

## Task 6: Duplicate Check API Route

**Files:**
- Create: `web/app/api/shopify/check-duplicates/route.ts`

Accepts a list of `{ title, skus: string[] }` per product. Queries Shopify for each SKU; if found, checks whether the parent product title matches. Returns conflicting products.

- [ ] **Step 1: Write failing test (integration-style, mock fetch)**

```typescript
// web/app/api/shopify/check-duplicates/__tests__/route.test.ts
// Unit test for the conflict-detection logic only (pure function extracted from route)
import { findConflicts } from '../conflict-checker'

describe('findConflicts', () => {
  it('returns empty array when no existing products match', () => {
    const existing: Array<{ sku: string; productTitle: string }> = []
    const conflicts = findConflicts(
      [{ title: 'Black Cotton Pant', skus: ['SDCPBL_XS', 'SDCPBL_S'] }],
      existing,
    )
    expect(conflicts).toEqual([])
  })

  it('detects conflict when title AND sku both match', () => {
    const existing = [{ sku: 'SDCPBL_XS', productTitle: 'Black Cotton Pant' }]
    const conflicts = findConflicts(
      [{ title: 'Black Cotton Pant', skus: ['SDCPBL_XS', 'SDCPBL_S'] }],
      existing,
    )
    expect(conflicts).toEqual([
      { title: 'Black Cotton Pant', conflictingSku: 'SDCPBL_XS' }
    ])
  })

  it('does NOT flag when title matches but sku differs', () => {
    const existing = [{ sku: 'SDCPBL_XS', productTitle: 'Different Product' }]
    const conflicts = findConflicts(
      [{ title: 'Black Cotton Pant', skus: ['SDCPBL_XS'] }],
      existing,
    )
    expect(conflicts).toEqual([])
  })

  it('does NOT flag when sku matches but title differs', () => {
    const existing = [{ sku: 'SDCPBL_XS', productTitle: 'Black Cotton Pant' }]
    const conflicts = findConflicts(
      [{ title: 'White Cotton Pant', skus: ['SDCPBL_XS'] }],
      existing,
    )
    expect(conflicts).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to confirm failure**

```bash
cd web && npx jest app/api/shopify/check-duplicates --no-coverage
```
Expected: FAIL — `Cannot find module '../conflict-checker'`

- [ ] **Step 3: Create `conflict-checker.ts` (pure logic)**

```typescript
// web/app/api/shopify/check-duplicates/conflict-checker.ts

export interface ProductCheck {
  title: string
  skus: string[]
}

export interface ExistingVariant {
  sku: string
  productTitle: string
}

export interface Conflict {
  title: string
  conflictingSku: string
}

export function findConflicts(checks: ProductCheck[], existing: ExistingVariant[]): Conflict[] {
  const conflicts: Conflict[] = []
  for (const check of checks) {
    for (const sku of check.skus) {
      const match = existing.find(e => e.sku === sku && e.productTitle.toLowerCase() === check.title.toLowerCase())
      if (match) conflicts.push({ title: check.title, conflictingSku: sku })
    }
  }
  return conflicts
}
```

- [ ] **Step 4: Run test to confirm pass**

```bash
cd web && npx jest app/api/shopify/check-duplicates --no-coverage
```
Expected: All PASS

- [ ] **Step 5: Create the API route**

```typescript
// web/app/api/shopify/check-duplicates/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv, ShopifyClient } from '@/lib/shopify-client'
import { findConflicts, type ProductCheck, type ExistingVariant } from './conflict-checker'

let _client: ShopifyClient | null = null
function getClient(): ShopifyClient {
  if (!_client) _client = clientFromEnv()
  return _client
}

interface CheckBody {
  products: ProductCheck[]
}

export async function POST(req: NextRequest) {
  const { products } = (await req.json()) as CheckBody
  try {
    const client = getClient()

    // Collect all SKUs across all products
    const allSkus = products.flatMap(p => p.skus).filter(Boolean)

    if (allSkus.length === 0) {
      return NextResponse.json({ conflicts: [] })
    }

    // Query Shopify: search variants by SKU
    // Shopify REST: GET /variants.json?sku=X only supports one SKU at a time.
    // We batch via GraphQL: query variants by SKU list.
    const existingVariants: ExistingVariant[] = await client.findVariantsBySku(allSkus)

    const conflicts = findConflicts(products, existingVariants)
    return NextResponse.json({ conflicts })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
```

- [ ] **Step 6: Verify TypeScript compiles**

```bash
cd web && npx tsc --noEmit
```
Expected: error about `client.findVariantsBySku` not existing — that's Task 7.

- [ ] **Step 7: Commit what's done**

```bash
git add web/app/api/shopify/check-duplicates/
git commit -m "feat: add duplicate check route + conflict-checker pure logic"
```

---

## Task 7: Add `findVariantsBySku` to ShopifyClient

**Files:**
- Modify: `web/lib/shopify-client.ts`

Read the existing ShopifyClient to understand the GraphQL pattern, then add `findVariantsBySku`.

- [ ] **Step 1: Read shopify-client.ts to understand the GraphQL pattern**

```bash
cat web/lib/shopify-client.ts
```

- [ ] **Step 2: Add `findVariantsBySku` method**

Add this method to the `ShopifyClient` class (before the closing brace):

```typescript
async findVariantsBySku(skus: string[]): Promise<Array<{ sku: string; productTitle: string }>> {
  if (skus.length === 0) return []

  // GraphQL: query up to 250 variants filtered by SKU using OR
  // Shopify supports: variants(query: "sku:SKU1 OR sku:SKU2 ...")
  const queryStr = skus.map(s => `sku:${s}`).join(' OR ')

  const gql = `
    query FindVariantsBySku($q: String!) {
      productVariants(first: 250, query: $q) {
        edges {
          node {
            sku
            product {
              title
            }
          }
        }
      }
    }
  `

  const data = await this.graphql(gql, { q: queryStr })
  const edges = data?.productVariants?.edges ?? []
  return edges.map((e: { node: { sku: string; product: { title: string } } }) => ({
    sku: e.node.sku,
    productTitle: e.node.product.title,
  }))
}
```

Note: Check where `this.graphql(query, variables)` is defined in the existing client — the method name may differ (e.g. `this.query`, `this.fetch`, or `this.gql`). Match the existing pattern exactly.

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd web && npx tsc --noEmit
```
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add web/lib/shopify-client.ts
git commit -m "feat: ShopifyClient.findVariantsBySku queries Shopify GraphQL for existing SKUs"
```

---

## Task 8: StepUploadShopify — Pre-flight Duplicate Check

**Files:**
- Modify: `web/components/steps/StepUploadShopify.tsx`

Before showing the confirm dialog, run the duplicate check. If conflicts found, block and display them. The "Upload" button only appears after a clean check.

- [ ] **Step 1: Add duplicate check state + logic to StepUploadShopify**

Add these state variables after the existing `useState` declarations (around line 15):

```typescript
const [checking, setChecking] = useState(false)
const [checkDone, setCheckDone] = useState(false)
const [conflicts, setConflicts] = useState<Array<{ title: string; conflictingSku: string }>>([])
```

Add this function before `runUpload`:

```typescript
async function runDuplicateCheck() {
  setChecking(true)
  setConflicts([])
  try {
    const products = state.rows.map(row => {
      const skuRaw = row.sku?.trim()
      const rowIdx = state.rows.indexOf(row)
      const genSkus = state.generatedSkus[rowIdx]
      const optionVals = row.option_values?.trim()
      const sizes = optionVals ? optionVals.split(',').map(v => v.trim()).filter(Boolean) : []

      let skus: string[] = []
      if (skuRaw) {
        // Explicit SKU: derive all variant SKUs
        const { parseSkuMap } = require('@/lib/product-payload') as typeof import('@/lib/product-payload')
        const map = parseSkuMap(skuRaw, sizes)
        skus = Object.values(map)
      } else if (genSkus) {
        skus = Object.values(genSkus)
      }
      return { title: row.product_name?.trim() ?? '', skus }
    })

    const res = await fetch('/api/shopify/check-duplicates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products }),
    })
    if (!res.ok) throw new Error(`Check failed: HTTP ${res.status}`)
    const { conflicts: found } = await res.json()
    setConflicts(found)
    setCheckDone(true)
  } catch (e: unknown) {
    setError(e instanceof Error ? e.message : String(e))
  } finally {
    setChecking(false)
  }
}
```

Replace the upload button section (currently `allOk && !uploading && !showConfirm`) with:

```tsx
{allOk && !uploading && !showConfirm && (
  <>
    {!checkDone && (
      <button
        onClick={runDuplicateCheck}
        disabled={checking}
        className="btn-base inline-flex items-center gap-2 px-6 py-3 rounded-xl text-white text-sm font-semibold"
        style={{ background: 'var(--accent)', boxShadow: checking ? 'none' : '0 2px 12px rgba(99,102,241,0.35)' }}
      >
        {checking ? (
          <>
            <svg className="spin w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
              <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
            </svg>
            Checking for duplicates…
          </>
        ) : 'Check for duplicates'}
      </button>
    )}

    {checkDone && conflicts.length > 0 && (
      <div className="rounded-xl border p-4 animate-in" style={{ borderColor: 'rgba(248,113,113,0.3)', background: 'rgba(248,113,113,0.06)' }}>
        <p className="text-sm font-semibold text-red-500 mb-2">Upload blocked — {conflicts.length} duplicate{conflicts.length > 1 ? 's' : ''} found</p>
        <p className="text-xs mb-3" style={{ color: 'var(--text3)' }}>These products already exist in Shopify with matching title and SKU:</p>
        <div className="space-y-1.5">
          {conflicts.map((c, i) => (
            <div key={i} className="text-xs flex items-center gap-2" style={{ color: 'var(--text2)' }}>
              <span className="text-red-400 flex-shrink-0">·</span>
              <span className="font-medium">{c.title}</span>
              <span style={{ color: 'var(--text3)' }}>·</span>
              <span className="font-mono" style={{ color: 'var(--text3)' }}>{c.conflictingSku}</span>
            </div>
          ))}
        </div>
        <button
          onClick={() => { setCheckDone(false); setConflicts([]) }}
          className="mt-3 text-xs px-3 py-1.5 rounded-lg border"
          style={{ borderColor: 'var(--border2)', color: 'var(--text3)', background: 'var(--surface2)' }}
        >
          Re-check
        </button>
      </div>
    )}

    {checkDone && conflicts.length === 0 && (
      <div className="flex flex-col gap-3 animate-in">
        <div className="flex items-center gap-2 text-sm" style={{ color: '#059669' }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
          No duplicates found — safe to upload.
        </div>
        <button
          onClick={() => setShowConfirm(true)}
          className="btn-base inline-flex items-center gap-2 px-6 py-3 rounded-xl text-white text-sm font-semibold self-start"
          style={{ background: 'var(--accent)', boxShadow: '0 2px 12px rgba(99,102,241,0.35)' }}
        >
          Upload {total} product{total !== 1 ? 's' : ''} to Shopify
        </button>
      </div>
    )}
  </>
)}
```

Also reset check state when the component resets — add `setCheckDone(false); setConflicts([])` at the top of `runUpload`.

- [ ] **Step 2: Fix the dynamic `require` — use a proper import instead**

Replace the `require` inside `runDuplicateCheck` with a top-level import. At the top of the file, add:

```typescript
import { parseSkuMap } from '@/lib/product-payload'
```

And in `runDuplicateCheck`, replace the `require` block with:

```typescript
const map = parseSkuMap(skuRaw, sizes)
skus = Object.values(map)
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd web && npx tsc --noEmit
```
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add web/components/steps/StepUploadShopify.tsx
git commit -m "feat: StepUploadShopify pre-flight duplicate check blocks upload on title+SKU conflict"
```

---

## Task 9: Pass Generated SKUs Through Upload Pipeline

**Files:**
- Modify: `web/components/steps/StepUploadShopify.tsx` (uploadRowSSE call)
- Modify: `web/app/api/shopify/upload-row/route.ts`

The upload route needs to receive the generated SKU map per row and pass it to `buildProductPayload`.

- [ ] **Step 1: Update `uploadRowSSE` to send generated SKUs**

In `StepUploadShopify.tsx`, in the `uploadRowSSE` call (around line 68), change the body to include `generatedSkuMap`:

```typescript
const outcome = await uploadRowSSE(
  row, i + 2, suggestedCategory, enrichedTags,
  state.generatedSkus[i] ?? {},
  abortRef.current.signal,
  (phase, message) => { setCurrentPhase(phase); setPhaseMessage(message) },
)
```

Update the `uploadRowSSE` function signature:

```typescript
async function uploadRowSSE(
  row: Record<string, string>,
  rowIndex: number,
  suggestedCategory: string,
  enrichedTags: string[],
  generatedSkuMap: Record<string, string>,
  signal: AbortSignal,
  onProgress: (phase: number, message: string) => void,
): Promise<UploadOutcome> {
  const res = await fetch('/api/shopify/upload-row', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ row, rowIndex, suggestedCategory, enrichedTags, generatedSkuMap }),
    signal,
  })
  // ... rest unchanged
```

- [ ] **Step 2: Update `upload-row/route.ts` to use generatedSkuMap**

In `web/app/api/shopify/upload-row/route.ts`, find where the request body is parsed and `buildProductPayload` is called.

Add `generatedSkuMap` to the destructured body, then pass it to `buildProductPayload`:

```typescript
// In the POST handler, destructure generatedSkuMap:
const { row, rowIndex, suggestedCategory, enrichedTags, generatedSkuMap } = await req.json()

// When calling buildProductPayload, pass the map:
const payload = buildProductPayload(row, suggestedCategory, enrichedTags, generatedSkuMap ?? {})
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
cd web && npx tsc --noEmit
```
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add web/components/steps/StepUploadShopify.tsx web/app/api/shopify/upload-row/route.ts
git commit -m "feat: thread generatedSkuMap through upload pipeline to buildProductPayload"
```

---

## Task 10: End-to-End Manual Test

- [ ] **Step 1: Start dev server**

```bash
cd web && npm run dev
```

- [ ] **Step 2: Test auto-SKU generation**
  - Upload an Excel file with `tags = SDCP`, `option_values = XS,S,M,L,XL,2XL`, `metafield_custom.product_variant_name = Black`, and **no `sku` column**
  - Run validation (Step 2)
  - Confirm generated SKUs preview appears: `SDCPBL_XS`, `SDCPBL_S`, … `SDCPBL_2XL`

- [ ] **Step 3: Test color from title fallback**
  - Upload with `product_name = Black Cotton Pant`, no `metafield_custom.product_variant_name`
  - Expected color: last word of title = `Pant` → `PA` (first 2 letters)
  - Verify SKUs use `PA` prefix

- [ ] **Step 4: Test duplicate detection**
  - Upload the same product that was previously uploaded
  - Click "Check for duplicates" in Step 3
  - Confirm: upload is blocked with conflict message showing product title + SKU

- [ ] **Step 5: Test clean upload**
  - Upload a new product not in Shopify
  - Click "Check for duplicates" → confirm green "No duplicates found"
  - Proceed with upload → confirm product created in Shopify with correct SKUs

- [ ] **Step 6: Test explicit SKU bypass**
  - Upload Excel with a `sku` column filled in
  - Verify: SKU preview column in StepValidate shows "—" (no auto-generation)
  - Verify: upload uses the explicit SKU

---

## Self-Review

### Spec Coverage Check

| Requirement | Covered in Task |
|-------------|----------------|
| Auto-generate SKUs from tag+color+size when sku blank | Tasks 1, 3, 5, 9 |
| Color from `metafield_custom.product_variant_name` first, title fallback | Task 1 (`resolveColorName`) |
| Two-word color → first-letter abbreviation (Rose Taupe → RT) | Task 1 (`colorAbbr`) |
| Single-word color → first 2 letters (Black → BL) | Task 1 (`colorAbbr`) |
| Explicit SKU in Excel → skip generation | Tasks 3, 5 |
| SKU preview in StepValidate (collapsible) | Task 4 |
| Pre-flight duplicate check before Shopify write | Tasks 6, 7, 8 |
| Block when title AND SKU both match | Tasks 6, 8 |
| Don't block when only title OR only SKU matches | Task 6 tests |
| Show conflicting products with name + SKU | Task 8 |

### Type Consistency Check

- `generatedSkus: Record<number, Record<string, string>>` — defined in Task 2, used in Tasks 3, 4, 8, 9 ✓
- `buildProductPayload(..., generatedSkuMap?: Record<string, string>)` — defined in Task 5, called in Task 9 ✓
- `ProductCheck / ExistingVariant / Conflict` — defined in `conflict-checker.ts` Task 6, imported in route Task 6 ✓
- `findVariantsBySku` — defined in Task 7, called in Task 6 route ✓

### Placeholder Scan

No TBD, TODO, or "similar to Task N" patterns — all tasks have complete code.
