'use client'

import { useState, useEffect, useCallback } from 'react'
import type { EditorKind, CollectionMetafieldDef } from '@/lib/collection-metafields'

interface Props {
  kind: EditorKind
  def: CollectionMetafieldDef
  value: string | string[]
  onChange: (value: string | string[]) => void
}

interface Option { id: string; label: string }

const isList = (k: EditorKind) => k === 'metaobject_ref_list' || k === 'product_ref_list'

export default function RefPicker({ kind, def, value, onChange }: Props) {
  const [q, setQ] = useState('')
  const [options, setOptions] = useState<Option[]>([])
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)

  const selected: string[] = isList(kind)
    ? (Array.isArray(value) ? value : [])
    : typeof value === 'string' && value ? [value] : []

  const fetchOptions = useCallback(async (search: string) => {
    setLoading(true)
    try {
      let url = ''
      if (kind === 'page_ref') {
        url = `/api/shopify/collections/pages?q=${encodeURIComponent(search)}`
      } else if (kind === 'metaobject_ref' || kind === 'metaobject_ref_list') {
        url = `/api/shopify/collections/metaobjects?definitionId=${encodeURIComponent(def.metaobjectDefinitionId ?? '')}&q=${encodeURIComponent(search)}`
      } else {
        // product_ref / product_ref_list use POST search-products; ids are numeric -> wrap as GIDs.
        // search-products has no "all products" query, so on empty search we send 'a' as a broad
        // seed term (matches most titles). Users type to narrow; products with no 'a' need a search.
        const res = await fetch('/api/shopify/search-products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filters: [{ field: 'title', operator: 'contains_all', value: search || 'a' }] }),
        })
        const data = await res.json()
        const opts: Option[] = (data.products ?? []).map((p: { id: string; title: string }) => ({ id: `gid://shopify/Product/${p.id}`, label: p.title }))
        setOptions(opts)
        setLabels(prev => ({ ...prev, ...Object.fromEntries(opts.map(o => [o.id, o.label])) }))
        return
      }
      const res = await fetch(url)
      const data = await res.json()
      const raw: { id: string; title?: string; displayName?: string }[] = data.pages ?? data.metaobjects ?? []
      const opts: Option[] = raw.map(r => ({ id: r.id, label: r.title ?? r.displayName ?? r.id }))
      setOptions(opts)
      setLabels(prev => ({ ...prev, ...Object.fromEntries(opts.map(o => [o.id, o.label])) }))
    } finally {
      setLoading(false)
    }
  }, [kind, def.metaobjectDefinitionId])

  // Load options when the picker opens
  useEffect(() => {
    if (open && options.length === 0) fetchOptions('')
  }, [open, options.length, fetchOptions])

  function pick(id: string) {
    if (isList(kind)) {
      if (selected.includes(id)) return
      onChange([...selected, id])
    } else {
      onChange(id)
      setOpen(false)
      setOptions([])
    }
  }
  function unpick(id: string) {
    if (isList(kind)) onChange(selected.filter(s => s !== id))
    else onChange('')
  }

  return (
    <div className="space-y-2">
      {/* Selected chips */}
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map(id => (
            <span key={id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs" style={{ background: 'var(--surface2)', color: 'var(--text2)' }}>
              {labels[id] ?? id}
              <button type="button" onClick={() => unpick(id)} style={{ color: 'var(--error)' }}>×</button>
            </span>
          ))}
        </div>
      )}

      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="px-3 py-2 rounded-lg border text-sm" style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}>
          {selected.length ? 'Edit selection' : 'Select…'}
        </button>
      ) : (
        <div className="rounded-lg border p-2 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
          <div className="flex gap-2">
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); fetchOptions(q) } }}
              placeholder="Search…"
              className="flex-1 px-2 py-1.5 rounded-lg border text-sm"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }}
            />
            <button type="button" onClick={() => fetchOptions(q)} className="px-2 py-1.5 rounded-lg text-white text-xs" style={{ background: 'var(--accent)' }}>Go</button>
            <button type="button" onClick={() => { setOpen(false); setOptions([]) }} className="px-2 py-1.5 rounded-lg text-xs border" style={{ borderColor: 'var(--border2)', color: 'var(--text3)' }}>Close</button>
          </div>
          <div className="max-h-48 overflow-auto rounded-lg border" style={{ borderColor: 'var(--border)' }}>
            {loading && <p className="px-3 py-2 text-xs" style={{ color: 'var(--text3)' }}>Loading…</p>}
            {!loading && options.length === 0 && <p className="px-3 py-2 text-xs" style={{ color: 'var(--text3)' }}>No results.</p>}
            {options.map(o => (
              <button key={o.id} type="button" onClick={() => pick(o.id)} className="block w-full text-left px-3 py-2 text-sm border-b hover:opacity-80"
                style={{ color: 'var(--text)', borderColor: 'var(--border)', background: selected.includes(o.id) ? 'var(--surface2)' : 'transparent' }}>
                {selected.includes(o.id) ? '✓ ' : '+ '}{o.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
