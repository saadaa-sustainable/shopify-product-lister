'use client'

import { useState, useEffect, useCallback } from 'react'
import type { EditorKind, CollectionMetafieldDef } from '@/lib/collection-metafields'
import { Button, Input, Textarea } from '@/components/ui'
import RefSearchInput from './RefSearchInput'
import RefResultsList from './RefResultsList'

interface Props {
  kind: EditorKind
  def: CollectionMetafieldDef
  value: string | string[]
  initialLabels?: Record<string, string>
  onChange: (value: string | string[]) => void
}

interface Option { id: string; label: string }
interface MoField { key: string; name: string; type: string; required: boolean }

const isList = (k: EditorKind) => k === 'metaobject_ref_list' || k === 'product_ref_list'
const isMetaobject = (k: EditorKind) => k === 'metaobject_ref' || k === 'metaobject_ref_list'

function humanize(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

// Wrap numeric product ids from search-products as GIDs.
async function searchProducts(q: string): Promise<Option[]> {
  const res = await fetch('/api/shopify/search-products', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filters: [{ field: 'title', operator: 'contains_all', value: q || 'a' }] }),
  })
  const data = await res.json()
  return (data.products ?? []).map((p: { id: string; title: string }) => ({ id: `gid://shopify/Product/${p.id}`, label: p.title }))
}

export default function RefPicker({ kind, def, value, initialLabels, onChange }: Props) {
  const [q, setQ] = useState('')
  const [options, setOptions] = useState<Option[]>([])
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const selected: string[] = isList(kind)
    ? (Array.isArray(value) ? value : [])
    : typeof value === 'string' && value ? [value] : []

  const fetchOptions = useCallback(async (search: string) => {
    setLoading(true)
    try {
      if (kind === 'product_ref' || kind === 'product_ref_list') {
        const opts = await searchProducts(search)
        setOptions(opts)
        setLabels(prev => ({ ...prev, ...Object.fromEntries(opts.map(o => [o.id, o.label])) }))
        return
      }
      const url = kind === 'page_ref'
        ? `/api/shopify/collections/pages?q=${encodeURIComponent(search)}`
        : `/api/shopify/collections/metaobjects?definitionId=${encodeURIComponent(def.metaobjectDefinitionId ?? '')}&q=${encodeURIComponent(search)}`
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

  useEffect(() => {
    if (open && !creating && options.length === 0) fetchOptions('')
  }, [open, creating, options.length, fetchOptions])

  function pick(id: string) {
    if (isList(kind)) {
      if (!selected.includes(id)) onChange([...selected, id])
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

  function onCreated(id: string, displayName: string) {
    setLabels(prev => ({ ...prev, [id]: displayName }))
    setCreating(false)
    setOptions([]) // force refresh next open
    pick(id)
    if (isList(kind)) setOpen(true)
  }

  return (
    <div className="space-y-2">
      {/* Selected chips */}
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map(id => (
            <span key={id} className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-medium" style={{ background: 'var(--accent-warm-tint)', color: 'var(--text)' }}>
              {isMetaobject(kind) ? (
                <button type="button" onClick={() => setEditingId(id)} title="Edit this entry" className="inline-flex items-center gap-1 hover:underline">
                  {labels[id] ?? initialLabels?.[id] ?? id}
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.6 }}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                </button>
              ) : (
                <span>{labels[id] ?? initialLabels?.[id] ?? id}</span>
              )}
              <button type="button" onClick={() => unpick(id)} aria-label="Remove" className="hover:opacity-70" style={{ color: 'var(--text2)' }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </span>
          ))}
        </div>
      )}

      {editingId ? (
        <MetaobjectEditForm
          id={editingId}
          onCancel={() => setEditingId(null)}
          onSaved={(name) => { setLabels(prev => (editingId ? { ...prev, [editingId]: name } : prev)); setEditingId(null) }}
        />
      ) : !open ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setOpen(true)}
          icon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>}
        >
          {selected.length ? 'Edit selection' : 'Select…'}
        </Button>
      ) : creating && def.metaobjectDefinitionId ? (
        <MetaobjectCreateForm
          definitionId={def.metaobjectDefinitionId}
          typeName={def.name}
          onCancel={() => setCreating(false)}
          onCreated={onCreated}
        />
      ) : (
        <div className="rounded-xl border p-2.5 space-y-2.5" style={{ borderColor: 'var(--border)', background: 'var(--bg-white)' }}>
          <RefSearchInput
            value={q}
            onChange={setQ}
            onSearch={() => fetchOptions(q)}
            onClose={() => { setOpen(false); setOptions([]) }}
          />
          <RefResultsList loading={loading} options={options} selected={selected} onPick={pick} />
          {isMetaobject(kind) && def.metaobjectDefinitionId && (
            <button type="button" onClick={() => setCreating(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold transition-opacity hover:opacity-70" style={{ color: 'var(--text-link)' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>
              Create new {def.name}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ── Inline metaobject create form ──────────────────────────────────────────

function MetaobjectCreateForm({ definitionId, typeName, onCancel, onCreated }: {
  definitionId: string
  typeName: string
  onCancel: () => void
  onCreated: (id: string, displayName: string) => void
}) {
  const [fields, setFields] = useState<MoField[]>([])
  const [values, setValues] = useState<Record<string, string>>({})
  const [productLabels, setProductLabels] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const res = await fetch(`/api/shopify/collections/metaobject-fields?definitionId=${encodeURIComponent(definitionId)}`)
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Load failed')
        if (active) setFields(data.fields ?? [])
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Load failed')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [definitionId])

  function set(key: string, v: string) {
    setValues(prev => ({ ...prev, [key]: v }))
  }

  async function submit() {
    const filled = fields.map(f => ({ key: f.key, value: values[f.key] ?? '' })).filter(x => x.value.trim() !== '')
    if (!filled.length) { setError('Fill at least one field.'); return }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/shopify/collections/metaobject-create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ definitionId, fields: filled }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Create failed')
      onCreated(json.id, json.displayName || 'New entry')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Create failed')
    } finally {
      setBusy(false)
    }
  }

  const compact = 'min-h-[36px] px-2.5 py-1.5 text-sm'

  return (
    <div className="rounded-xl border p-3 space-y-3" style={{ borderColor: 'var(--accent-amber)', background: 'var(--bg-white)' }}>
      <div className="flex items-center justify-between">
        <h5 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>New {typeName}</h5>
        <button type="button" onClick={onCancel} className="text-xs font-medium" style={{ color: 'var(--text3)' }}>Back to list</button>
      </div>

      {loading && <p className="text-xs" style={{ color: 'var(--text3)' }}>Loading fields…</p>}

      {!loading && (
        <div className="space-y-2.5 max-h-80 overflow-auto pr-1">
          {fields.map(f => (
            <div key={f.key}>
              <label htmlFor={f.type === 'product_reference' ? undefined : `metaobject-create-${definitionId.replace(/[^a-zA-Z0-9_-]/g, '-')}-${f.key}`} className="block text-xs font-medium mb-1" style={{ color: 'var(--text2)' }}>{humanize(f.name)}</label>
              {f.type === 'multi_line_text_field' ? (
                <Textarea id={`metaobject-create-${definitionId.replace(/[^a-zA-Z0-9_-]/g, '-')}-${f.key}`} rows={2} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} className={compact} style={{ minHeight: undefined }} />
              ) : f.type === 'product_reference' ? (
                <MoProductField
                  value={values[f.key] ?? ''}
                  label={productLabels[f.key]}
                  fieldLabel={humanize(f.name)}
                  onChange={(gid, lbl) => { set(f.key, gid); setProductLabels(p => ({ ...p, [f.key]: lbl })) }}
                />
              ) : (
                <Input id={`metaobject-create-${definitionId.replace(/[^a-zA-Z0-9_-]/g, '-')}-${f.key}`} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} className={compact} />
              )}
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-xs" style={{ color: 'var(--error-text)' }}>{error}</p>}

      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} className="flex-1">Cancel</Button>
        <Button type="button" onClick={submit} loading={busy} disabled={loading} className="flex-1">
          {`Create ${typeName}`}
        </Button>
      </div>
    </div>
  )
}

// Single product picker used inside metaobject create forms.
function MoProductField({ value, label, fieldLabel, onChange }: {
  value: string
  label?: string
  fieldLabel: string
  onChange: (gid: string, label: string) => void
}) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Option[]>([])
  const [openList, setOpenList] = useState(false)
  const [loading, setLoading] = useState(false)

  async function run() {
    if (!q.trim()) return
    setLoading(true)
    try {
      setResults(await searchProducts(q.trim()))
      setOpenList(true)
    } finally {
      setLoading(false)
    }
  }

  if (value && !openList) {
    return (
      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-sm" style={{ borderColor: 'var(--border)', background: 'var(--bg-white)', color: 'var(--text)' }}>
        <span className="truncate flex-1">{label ?? value}</span>
        <button type="button" onClick={() => { onChange('', ''); setOpenList(true) }} className="text-xs font-medium" style={{ color: 'var(--text-link)' }}>Change</button>
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <Input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); run() } }} placeholder="Search product…" aria-label={`Search ${fieldLabel}`} className="min-h-[36px] px-2.5 py-1.5 text-sm" />
        <Button type="button" size="sm" variant="secondary" onClick={run} loading={loading} className="shrink-0">Find</Button>
      </div>
      {openList && results.length > 0 && (
        <div className="max-h-32 overflow-auto rounded-lg border" style={{ borderColor: 'var(--border)' }}>
          {results.map(r => (
            <button key={r.id} type="button" onClick={() => { onChange(r.id, r.label); setOpenList(false); setResults([]) }} className="block w-full text-left px-2.5 py-1.5 text-sm border-b last:border-b-0 hover:opacity-80" style={{ color: 'var(--text)', borderColor: 'var(--border-soft)' }}>{r.label}</button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Inline metaobject edit form (opens when a metaobject chip is clicked) ───

function MetaobjectEditForm({ id, onCancel, onSaved }: {
  id: string
  onCancel: () => void
  onSaved: (displayName: string) => void
}) {
  const [fields, setFields] = useState<(MoField & { value: string; refLabel?: string })[]>([])
  const [values, setValues] = useState<Record<string, string>>({})
  const [productLabels, setProductLabels] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const res = await fetch(`/api/shopify/collections/metaobject?id=${encodeURIComponent(id)}`)
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Load failed')
        if (!active) return
        const fs = (data.fields ?? []) as (MoField & { value: string; refLabel?: string })[]
        setFields(fs)
        setValues(Object.fromEntries(fs.map(f => [f.key, f.value ?? ''])))
        setProductLabels(Object.fromEntries(fs.filter(f => f.refLabel).map(f => [f.key, f.refLabel as string])))
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Load failed')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [id])

  function set(key: string, v: string) { setValues(prev => ({ ...prev, [key]: v })) }

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      const payload = fields.map(f => ({ key: f.key, value: values[f.key] ?? '' }))
      const res = await fetch('/api/shopify/collections/metaobject-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, fields: payload }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Update failed')
      onSaved(json.displayName || 'Entry')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed')
    } finally {
      setBusy(false)
    }
  }

  const compact = 'min-h-[36px] px-2.5 py-1.5 text-sm'

  return (
    <div className="rounded-xl border p-3 space-y-3" style={{ borderColor: 'var(--accent-amber)', background: 'var(--bg-white)' }}>
      <div className="flex items-center justify-between">
        <h5 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>Edit entry</h5>
        <button type="button" onClick={onCancel} className="text-xs font-medium" style={{ color: 'var(--text3)' }}>Back</button>
      </div>
      {loading && <p className="text-xs" style={{ color: 'var(--text3)' }}>Loading…</p>}
      {!loading && (
        <div className="space-y-2.5 max-h-80 overflow-auto pr-1">
          {fields.map(f => (
            <div key={f.key}>
              <label htmlFor={f.type === 'product_reference' ? undefined : `metaobject-edit-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}-${f.key}`} className="block text-xs font-medium mb-1" style={{ color: 'var(--text2)' }}>{humanize(f.name)}</label>
              {f.type === 'multi_line_text_field' ? (
                <Textarea id={`metaobject-edit-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}-${f.key}`} rows={2} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} className={compact} style={{ minHeight: undefined }} />
              ) : f.type === 'product_reference' ? (
                <MoProductField value={values[f.key] ?? ''} label={productLabels[f.key]} fieldLabel={humanize(f.name)} onChange={(gid, lbl) => { set(f.key, gid); setProductLabels(p => ({ ...p, [f.key]: lbl })) }} />
              ) : (
                <Input id={`metaobject-edit-${id.replace(/[^a-zA-Z0-9_-]/g, '-')}-${f.key}`} value={values[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} className={compact} />
              )}
            </div>
          ))}
        </div>
      )}
      {error && <p className="text-xs" style={{ color: 'var(--error-text)' }}>{error}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} className="flex-1">Cancel</Button>
        <Button type="button" onClick={submit} loading={busy} disabled={loading} className="flex-1">Save entry</Button>
      </div>
    </div>
  )
}
