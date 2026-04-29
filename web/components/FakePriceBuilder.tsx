'use client'
import { useState, useCallback } from 'react'
import { buildSnippets, Category, FakePriceRow, TitleMatchRow, TagMatchRow } from '@/lib/fake-price-generator'

type Tab = 'title' | 'tag'

const SNIPPET_META = [
  {
    key: 'productMappingsLiquid' as const,
    label: 'product-card.liquid + price-list.liquid',
    hint: 'Replace the product_mappings assignment block',
    tabs: ['title'] as Tab[],
  },
  {
    key: 'tagOverrideLiquid' as const,
    label: 'price-list.liquid — tag override block',
    hint: 'Paste inside the {%- if matched_selling_price == 0 -%} section',
    tabs: ['tag'] as Tab[],
  },
  {
    key: 'sidecartJs' as const,
    label: 'sidecart-strickthrough-price.liquid',
    hint: 'Replace the discountedProductData array',
    tabs: ['title'] as Tab[],
  },
  {
    key: 'fittoraJs' as const,
    label: 'Fittora-homepage-price-update.liquid',
    hint: 'Replace the winterWearConfig array',
    tabs: ['title'] as Tab[],
  },
]

function pct(base: number, mrp: number) {
  if (mrp <= 0 || base <= 0) return null
  return Math.round((1 - base / mrp) * 100)
}

function rupees(paise: number) {
  return paise > 0 ? paise / 100 : ''
}

function toPaise(v: string) {
  const n = Math.round(parseFloat(v) * 100)
  return isNaN(n) ? 0 : n
}

// ── Title row editor ────────────────────────────────────────────────────────

function TitleTable({ rows, onChange }: {
  rows: TitleMatchRow[]
  onChange: (rows: TitleMatchRow[]) => void
}) {
  const add = () =>
    onChange([...rows, { kind: 'title', category: 'WOMEN', name: '', basePricePaise: 0, mrpPaise: 0 }])

  const update = useCallback((idx: number, field: string, value: string) => {
    onChange(rows.map((r, i) => {
      if (i !== idx) return r
      if (field === 'category') return { ...r, category: value as Category }
      if (field === 'name')     return { ...r, name: value }
      if (field === 'base')     return { ...r, basePricePaise: toPaise(value) }
      if (field === 'mrp')      return { ...r, mrpPaise: toPaise(value) }
      return r
    }))
  }, [rows, onChange])

  const remove = (idx: number) => onChange(rows.filter((_, i) => i !== idx))

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              {['Category', 'Product Name (as in Shopify)', 'Base ₹ (selling)', 'MRP ₹ (slashed)', 'Discount', ''].map(h => (
                <th key={h} className="px-3 py-2 text-left text-xs font-semibold" style={{ color: 'var(--text2)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-xs" style={{ color: 'var(--text3)' }}>
                  No rows yet — click "+ Add product" below
                </td>
              </tr>
            )}
            {rows.map((row, idx) => {
              const d = pct(row.basePricePaise, row.mrpPaise)
              return (
                <tr key={idx} style={{ borderTop: '1px solid var(--border)' }}>
                  <td className="px-2 py-1.5">
                    <select
                      value={row.category}
                      onChange={e => update(idx, 'category', e.target.value)}
                      className="rounded px-1.5 py-0.5 text-xs border"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    >
                      <option>WOMEN</option>
                      <option>MEN</option>
                      <option>UNISEX</option>
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={row.name}
                      onChange={e => update(idx, 'name', e.target.value)}
                      placeholder="Airy Linen Pant"
                      className="rounded px-2 py-0.5 w-full text-xs border"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      value={rupees(row.basePricePaise)}
                      onChange={e => update(idx, 'base', e.target.value)}
                      placeholder="699"
                      className="rounded px-2 py-0.5 w-24 text-xs border"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      value={rupees(row.mrpPaise)}
                      onChange={e => update(idx, 'mrp', e.target.value)}
                      placeholder="799"
                      className="rounded px-2 py-0.5 w-24 text-xs border"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </td>
                  <td className="px-2 py-1.5 text-xs font-medium" style={{ color: d != null && d > 0 ? '#16a34a' : 'var(--text3)' }}>
                    {d != null && d > 0 ? `${d}% off` : '—'}
                  </td>
                  <td className="px-2 py-1.5">
                    <button
                      onClick={() => remove(idx)}
                      className="text-xs hover:opacity-70 transition-opacity"
                      style={{ color: '#ef4444' }}
                      aria-label="Remove row"
                    >✕</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <button
        onClick={add}
        className="text-xs px-3 py-1.5 rounded border border-dashed transition-colors hover:opacity-80"
        style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}
      >
        + Add product
      </button>
    </div>
  )
}

// ── Tag row editor ──────────────────────────────────────────────────────────

function TagTable({ rows, onChange }: {
  rows: TagMatchRow[]
  onChange: (rows: TagMatchRow[]) => void
}) {
  const add = () =>
    onChange([...rows, { kind: 'tag', tag: '', basePricePaise: 0, mrpPaise: 0 }])

  const update = useCallback((idx: number, field: string, value: string) => {
    onChange(rows.map((r, i) => {
      if (i !== idx) return r
      if (field === 'tag')  return { ...r, tag: value.toUpperCase().trim() }
      if (field === 'base') return { ...r, basePricePaise: toPaise(value) }
      if (field === 'mrp')  return { ...r, mrpPaise: toPaise(value) }
      return r
    }))
  }, [rows, onChange])

  const remove = (idx: number) => onChange(rows.filter((_, i) => i !== idx))

  return (
    <div className="space-y-3">
      <p className="text-xs" style={{ color: 'var(--text2)' }}>
        Tag-based overrides apply when <code className="px-1 rounded text-[11px]" style={{ background: 'var(--surface3)' }}>matched_selling_price == 0</code> (no title match found). The tag must be present on the Shopify product. No price-equality check — works on any variant price.
      </p>
      <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr style={{ background: 'var(--surface2)' }}>
              {['Shopify Tag', 'Base ₹ (selling)', 'MRP ₹ (slashed)', 'Discount', ''].map(h => (
                <th key={h} className="px-3 py-2 text-left text-xs font-semibold" style={{ color: 'var(--text2)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-xs" style={{ color: 'var(--text3)' }}>
                  No tags yet — click "+ Add tag" below
                </td>
              </tr>
            )}
            {rows.map((row, idx) => {
              const d = pct(row.basePricePaise, row.mrpPaise)
              return (
                <tr key={idx} style={{ borderTop: '1px solid var(--border)' }}>
                  <td className="px-2 py-1.5">
                    <input
                      value={row.tag}
                      onChange={e => update(idx, 'tag', e.target.value)}
                      placeholder="SURNS"
                      className="rounded px-2 py-0.5 w-32 text-xs border font-mono"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      value={rupees(row.basePricePaise)}
                      onChange={e => update(idx, 'base', e.target.value)}
                      placeholder="699"
                      className="rounded px-2 py-0.5 w-24 text-xs border"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      value={rupees(row.mrpPaise)}
                      onChange={e => update(idx, 'mrp', e.target.value)}
                      placeholder="799"
                      className="rounded px-2 py-0.5 w-24 text-xs border"
                      style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
                    />
                  </td>
                  <td className="px-2 py-1.5 text-xs font-medium" style={{ color: d != null && d > 0 ? '#16a34a' : 'var(--text3)' }}>
                    {d != null && d > 0 ? `${d}% off` : '—'}
                  </td>
                  <td className="px-2 py-1.5">
                    <button
                      onClick={() => remove(idx)}
                      className="text-xs hover:opacity-70 transition-opacity"
                      style={{ color: '#ef4444' }}
                      aria-label="Remove row"
                    >✕</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <button
        onClick={add}
        className="text-xs px-3 py-1.5 rounded border border-dashed transition-colors hover:opacity-80"
        style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}
      >
        + Add tag
      </button>
    </div>
  )
}

// ── Snippet output block ────────────────────────────────────────────────────

function SnippetBlock({ label, hint, code }: { label: string; hint: string; code: string }) {
  const [copied, setCopied] = useState(false)

  const copy = () => {
    navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="rounded-lg border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
      <div
        className="flex items-start justify-between gap-3 px-4 py-3"
        style={{ background: 'var(--surface2)', borderBottom: '1px solid var(--border)' }}
      >
        <div>
          <p className="text-xs font-semibold" style={{ color: 'var(--text)' }}>{label}</p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text3)' }}>{hint}</p>
        </div>
        <button
          onClick={copy}
          className="shrink-0 text-xs px-3 py-1 rounded font-medium transition-all"
          style={{
            background: copied ? '#16a34a' : 'var(--accent)',
            color: '#fff',
          }}
        >
          {copied ? '✓ Copied' : 'Copy'}
        </button>
      </div>
      <pre
        className="p-4 text-xs overflow-x-auto whitespace-pre-wrap leading-relaxed"
        style={{ color: 'var(--text2)', background: 'var(--surface)' }}
      >
        {code}
      </pre>
    </div>
  )
}

// ── Main component ──────────────────────────────────────────────────────────

export default function FakePriceBuilder() {
  const [activeTab, setActiveTab] = useState<Tab>('title')
  const [titleRows, setTitleRows] = useState<TitleMatchRow[]>([])
  const [tagRows, setTagRows]     = useState<TagMatchRow[]>([])

  const allRows: FakePriceRow[] = [...titleRows, ...tagRows]
  const snippets = allRows.length > 0 ? buildSnippets(allRows) : null

  // Which snippets to show depends on what's been filled
  const hasTitleRows = titleRows.some(r => r.name.trim() !== '')
  const hasTagRows   = tagRows.some(r => r.tag.trim() !== '')

  const visibleSnippets = SNIPPET_META.filter(m => {
    if (m.tabs.includes('title') && m.tabs.includes('tag')) return hasTitleRows || hasTagRows
    if (m.tabs.includes('title')) return hasTitleRows
    if (m.tabs.includes('tag'))   return hasTagRows
    return false
  })

  return (
    <div className="space-y-8">
      {/* Tab switcher */}
      <div className="flex gap-1 rounded-lg p-1" style={{ background: 'var(--surface2)', width: 'fit-content' }}>
        {([['title', 'Title / Name Match'], ['tag', 'Tag-based Override']] as [Tab, string][]).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className="px-4 py-1.5 rounded-md text-sm font-medium transition-all"
            style={activeTab === id
              ? { background: 'var(--surface)', color: 'var(--text)', boxShadow: 'var(--shadow-sm)' }
              : { color: 'var(--text2)' }
            }
          >
            {label}
          </button>
        ))}
      </div>

      {/* Editor */}
      {activeTab === 'title' ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
              Title Match
            </span>
            <span className="text-xs" style={{ color: 'var(--text3)' }}>
              Liquid checks: <code className="px-1 rounded" style={{ background: 'var(--surface3)' }}>product.title contains NAME</code> AND <code className="px-1 rounded" style={{ background: 'var(--surface3)' }}>product.price == SELL</code>
            </span>
          </div>
          <TitleTable rows={titleRows} onChange={setTitleRows} />
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: 'rgba(234,179,8,0.12)', color: '#b45309' }}>
              Tag Override
            </span>
            <span className="text-xs" style={{ color: 'var(--text3)' }}>
              Liquid checks: <code className="px-1 rounded" style={{ background: 'var(--surface3)' }}>product.tags contains TAG</code> — no price check needed
            </span>
          </div>
          <TagTable rows={tagRows} onChange={setTagRows} />
        </div>
      )}

      {/* Output snippets */}
      {snippets && visibleSnippets.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
            Generated Snippets
          </h3>
          {visibleSnippets.map(m => (
            <SnippetBlock
              key={m.key}
              label={m.label}
              hint={m.hint}
              code={snippets[m.key]}
            />
          ))}
        </div>
      )}

      {allRows.length === 0 && (
        <p className="text-xs text-center py-8" style={{ color: 'var(--text3)' }}>
          Add rows above to generate Liquid snippets.
        </p>
      )}
    </div>
  )
}
