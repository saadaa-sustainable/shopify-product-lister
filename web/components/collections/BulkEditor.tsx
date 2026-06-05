'use client'

import { useState, useEffect, useMemo } from 'react'

interface Core {
  id: string
  title: string
  handle: string
  descriptionHtml: string
  templateSuffix: string | null
  seoTitle: string
  seoDescription: string
  image: string | null
  isSmart: boolean
}

type Field = 'title' | 'descriptionHtml' | 'templateSuffix' | 'seoTitle' | 'seoDescription'
type Edits = Partial<Record<Field, string>>

const COLUMNS: { field: Field; label: string; kind: 'text' | 'area'; width: string }[] = [
  { field: 'title', label: 'Title', kind: 'text', width: 'min-w-[15rem]' },
  { field: 'descriptionHtml', label: 'Description (HTML)', kind: 'area', width: 'min-w-[18rem]' },
  { field: 'templateSuffix', label: 'Template suffix', kind: 'text', width: 'min-w-[10rem]' },
  { field: 'seoTitle', label: 'SEO title', kind: 'text', width: 'min-w-[14rem]' },
  { field: 'seoDescription', label: 'SEO description', kind: 'area', width: 'min-w-[16rem]' },
]

interface Props {
  ids: string[]
  onBack: () => void
  onOpenDetail: (c: { id: string; title: string }) => void
}

export default function BulkEditor({ ids, onBack, onOpenDetail }: Props) {
  const [rows, setRows] = useState<Core[]>([])
  const [edits, setEdits] = useState<Record<string, Edits>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [results, setResults] = useState<Record<string, 'ok' | string>>({})

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const res = await fetch('/api/shopify/collections/bulk-cores', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Load failed')
        if (active) setRows(data.collections ?? [])
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Load failed')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [ids])

  function orig(row: Core, f: Field): string {
    return f === 'templateSuffix' ? (row.templateSuffix ?? '') : (row[f] as string)
  }
  function val(row: Core, f: Field): string {
    const e = edits[row.id]?.[f]
    return e !== undefined ? e : orig(row, f)
  }
  function setVal(id: string, f: Field, v: string) {
    setResults({})
    setEdits(prev => ({ ...prev, [id]: { ...prev[id], [f]: v } }))
  }

  // Per-row changed field list.
  const changes = useMemo(() => {
    return rows
      .map(row => {
        const fields = (Object.keys(edits[row.id] ?? {}) as Field[]).filter(f => (edits[row.id]?.[f] ?? '') !== orig(row, f))
        return { row, fields }
      })
      .filter(x => x.fields.length > 0)
  }, [rows, edits])

  async function confirmSave() {
    setConfirmOpen(false)
    setSaving(true)
    const next: Record<string, 'ok' | string> = {}
    for (const { row, fields } of changes) {
      try {
        const body: Record<string, unknown> = { collectionId: row.id, collectionTitle: row.title, changedFields: fields }
        for (const f of fields) body[f] = edits[row.id]?.[f] ?? ''
        const res = await fetch('/api/shopify/collections/update-core', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        const json = await res.json()
        next[row.id] = res.ok ? 'ok' : (json.error || 'Failed')
      } catch (e) {
        next[row.id] = e instanceof Error ? e.message : 'Failed'
      }
    }
    setResults(next)
    setSaving(false)
    // Re-baseline succeeded rows so they no longer count as changed.
    setRows(prev => prev.map(r => {
      if (next[r.id] !== 'ok') return r
      const e = edits[r.id] ?? {}
      return {
        ...r,
        title: e.title ?? r.title,
        descriptionHtml: e.descriptionHtml ?? r.descriptionHtml,
        templateSuffix: e.templateSuffix !== undefined ? e.templateSuffix : r.templateSuffix,
        seoTitle: e.seoTitle ?? r.seoTitle,
        seoDescription: e.seoDescription ?? r.seoDescription,
      }
    }))
    setEdits(prev => { const n = { ...prev }; for (const id of Object.keys(next)) if (next[id] === 'ok') delete n[id]; return n })
  }

  const inputStyle = { background: 'var(--bg-white)', borderColor: 'var(--border)', color: 'var(--text)', ['--tw-ring-color' as string]: 'var(--accent-soft)' }

  return (
    <div className="space-y-5 pb-24">
      <div className="flex items-center justify-between gap-3">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium hover:opacity-70" style={{ color: 'var(--text2)' }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
          All collections
        </button>
        <div>
          <h1 className="text-xl font-bold text-right" style={{ color: 'var(--text)' }}>Bulk edit</h1>
          <p className="text-xs text-right" style={{ color: 'var(--text3)' }}>{ids.length} collection{ids.length === 1 ? '' : 's'}</p>
        </div>
      </div>

      {loading && <div className="rounded-2xl border p-8 text-sm animate-pulse" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text3)' }}>Loading collections…</div>}
      {error && <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{error}</div>}

      {!loading && rows.length > 0 && (
        <div className="rounded-2xl border overflow-x-auto" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                <th className="text-left font-bold text-xs uppercase tracking-wider px-3 py-3 sticky left-0 z-10" style={{ color: 'var(--text2)', background: 'var(--surface)' }}>Collection</th>
                {COLUMNS.map(col => (
                  <th key={col.field} className={`text-left font-bold text-xs uppercase tracking-wider px-3 py-3 ${col.width}`} style={{ color: 'var(--text2)' }}>{col.label}</th>
                ))}
                <th className="px-3 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const status = results[row.id]
                return (
                  <tr key={row.id} style={{ borderBottom: '1px solid var(--border-soft)' }}>
                    <td className="px-3 py-2.5 sticky left-0 z-10 align-top" style={{ background: 'var(--surface)' }}>
                      <div className="flex items-center gap-2 min-w-[12rem]">
                        {row.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={row.image} alt="" className="w-9 h-9 rounded-lg object-contain flex-shrink-0" style={{ background: 'var(--bg-muted)' }} />
                        ) : (
                          <div className="w-9 h-9 rounded-lg flex-shrink-0" style={{ background: 'var(--bg-muted)' }} />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold truncate" style={{ color: 'var(--text)' }}>{row.title}</p>
                          <p className="text-[11px]" style={{ color: 'var(--text3)' }}>{row.isSmart ? 'Smart' : 'Manual'}</p>
                        </div>
                      </div>
                    </td>
                    {COLUMNS.map(col => (
                      <td key={col.field} className="px-3 py-2.5 align-top">
                        {col.kind === 'area' ? (
                          <textarea rows={2} value={val(row, col.field)} onChange={e => setVal(row.id, col.field, e.target.value)} className={`w-full px-2.5 py-1.5 rounded-lg border text-sm resize-y focus:outline-none focus:ring-2 ${col.width}`} style={inputStyle} />
                        ) : (
                          <input value={val(row, col.field)} onChange={e => setVal(row.id, col.field, e.target.value)} className={`w-full px-2.5 py-1.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${col.width}`} style={inputStyle} />
                        )}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 align-top whitespace-nowrap">
                      <button onClick={() => onOpenDetail({ id: row.id, title: row.title })} className="text-xs font-semibold transition-opacity hover:opacity-70" style={{ color: 'var(--text-link)' }}>Metafields →</button>
                      {status === 'ok' && <span className="block text-[11px] mt-1" style={{ color: '#16a34a' }}>✓ saved</span>}
                      {status && status !== 'ok' && <span className="block text-[11px] mt-1" style={{ color: 'var(--error-text)' }}>{status}</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs" style={{ color: 'var(--text3)' }}>Tip: edit titles, descriptions, template and SEO inline. For banners, FAQ and other metafields, open a collection&apos;s <span className="font-semibold">Metafields →</span>.</p>

      {/* Sticky save bar */}
      {!loading && rows.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t backdrop-blur" style={{ background: 'color-mix(in srgb, var(--bg-base) 88%, transparent)', borderColor: 'var(--border)' }}>
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
            <span className="text-xs" style={{ color: 'var(--text3)' }}>
              {changes.length > 0 ? `${changes.length} collection${changes.length === 1 ? '' : 's'} changed` : 'No changes'}
            </span>
            <button
              onClick={() => setConfirmOpen(true)}
              disabled={saving || changes.length === 0}
              className="ml-auto px-5 py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed enabled:hover:brightness-105 active:scale-[0.98]"
              style={{ background: 'var(--accent)', color: 'var(--text-primary)' }}
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation dialog */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setConfirmOpen(false)}>
          <div className="w-full max-w-lg rounded-2xl border p-5 sm:p-6" style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-xl)' }} onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-base" style={{ color: 'var(--text)' }}>Write to Shopify?</h3>
            <p className="text-sm mt-1" style={{ color: 'var(--text2)' }}>Updating {changes.length} collection{changes.length === 1 ? '' : 's'} in the live store.</p>
            <ul className="mt-3 max-h-60 overflow-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
              {changes.map(({ row, fields }) => (
                <li key={row.id} className="px-3 py-2 text-sm border-b last:border-b-0" style={{ borderColor: 'var(--border-soft)' }}>
                  <span className="font-semibold" style={{ color: 'var(--text)' }}>{row.title}</span>
                  <span className="ml-2 text-xs" style={{ color: 'var(--text3)' }}>{fields.join(', ')}</span>
                </li>
              ))}
            </ul>
            <div className="flex gap-2.5 mt-5">
              <button onClick={() => setConfirmOpen(false)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold border hover:opacity-80" style={{ borderColor: 'var(--border-mid)', color: 'var(--text2)' }}>Cancel</button>
              <button onClick={confirmSave} className="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] hover:brightness-105" style={{ background: 'var(--accent)', color: 'var(--text-primary)' }}>Confirm &amp; write</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
