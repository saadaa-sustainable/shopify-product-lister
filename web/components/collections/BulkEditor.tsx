'use client'

import { useState, useEffect, useMemo, Fragment } from 'react'
import { Check, ExternalLink } from 'lucide-react'
import MetafieldEditor, { type FieldState } from './MetafieldEditor'
import BulkEditorField from './BulkEditorField'
import { Button, Modal, Spinner, Skeleton } from '@/components/ui'
import { parseMetafieldValue, serializeMetafieldValue, filterEditableDefs, type CollectionMetafieldDef } from '@/lib/collection-metafields'
import type { CollectionMetafieldValue } from '@/lib/shopify-client'
import { cdnImg } from '@/lib/cdn'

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

interface MfState {
  fields: FieldState[]
  previews: Record<string, string>
  refLabels: Record<string, string>
  initial: Record<string, string>
  loading: boolean
}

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
  const [mf, setMf] = useState<Record<string, MfState>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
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

  // ── Core field editing ──────────────────────────────────────────────────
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

  // ── Metafield editing (lazy per row) ────────────────────────────────────
  async function toggleExpand(id: string) {
    setExpanded(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
    if (mf[id]) return
    setMf(prev => ({ ...prev, [id]: { fields: [], previews: {}, refLabels: {}, initial: {}, loading: true } }))
    try {
      const res = await fetch(`/api/shopify/collections/${encodeURIComponent(id)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Load failed')
      const col = data.collection
      const defs = filterEditableDefs(data.definitions as CollectionMetafieldDef[])
      const existing = new Map((col.metafields as CollectionMetafieldValue[]).map(m => [`${m.namespace}.${m.key}`, m]))
      const fields: FieldState[] = defs.map(def => {
        const cur = existing.get(`${def.namespace}.${def.key}`)
        return { def, value: parseMetafieldValue(def.type, cur?.value ?? null) as string | string[] }
      })
      const initial: Record<string, string> = {}
      for (const f of fields) initial[`${f.def.namespace}.${f.def.key}`] = serializeMetafieldValue(f.def.type, f.value)
      setMf(prev => ({ ...prev, [id]: { fields, previews: col.previews ?? {}, refLabels: col.refLabels ?? {}, initial, loading: false } }))
    } catch {
      setMf(prev => ({ ...prev, [id]: { fields: [], previews: {}, refLabels: {}, initial: {}, loading: false } }))
    }
  }
  function mfFieldChange(id: string, key: string, value: string | string[]) {
    setResults({})
    setMf(prev => {
      const st = prev[id]; if (!st) return prev
      return { ...prev, [id]: { ...st, fields: st.fields.map(f => (`${f.def.namespace}.${f.def.key}` === key ? { ...f, value } : f)) } }
    })
  }
  function mfSetPreviews(id: string, p: Record<string, string>) {
    // Merge, never replace: two uploads finishing close together each send a map built before the
    // other's url existed, so replacing dropped the first image's preview.
    setMf(prev => { const st = prev[id]; return st ? { ...prev, [id]: { ...st, previews: { ...st.previews, ...p } } } : prev })
  }

  // ── Combined changes (core + metafields) per row ────────────────────────
  const changes = useMemo(() => {
    return rows.map(row => {
      const coreFields = (Object.keys(edits[row.id] ?? {}) as Field[]).filter(f => (edits[row.id]?.[f] ?? '') !== orig(row, f))
      const st = mf[row.id]
      const mfChanged: CollectionMetafieldValue[] = st
        ? st.fields
            .map(f => ({ namespace: f.def.namespace, key: f.def.key, type: f.def.type, value: serializeMetafieldValue(f.def.type, f.value), name: f.def.name }))
            .filter(m => m.value !== (st.initial[`${m.namespace}.${m.key}`] ?? '') && m.value !== '' && m.value !== '[]')
        : []
      return { row, coreFields, mfChanged }
    }).filter(x => x.coreFields.length || x.mfChanged.length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, edits, mf])

  async function confirmSave() {
    setConfirmOpen(false)
    setSaving(true)
    const next: Record<string, 'ok' | string> = {}
    for (const { row, coreFields, mfChanged } of changes) {
      try {
        if (coreFields.length) {
          const body: Record<string, unknown> = { collectionId: row.id, collectionTitle: row.title, changedFields: coreFields }
          for (const f of coreFields) body[f] = edits[row.id]?.[f] ?? ''
          const res = await fetch('/api/shopify/collections/update-core', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
          const json = await res.json()
          if (!res.ok) throw new Error(json.error || 'Core update failed')
        }
        if (mfChanged.length) {
          const res = await fetch('/api/shopify/collections/metafields', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ collectionId: row.id, collectionTitle: row.title, metafields: mfChanged }) })
          const json = await res.json()
          if (!res.ok) throw new Error(json.error || 'Metafield save failed')
        }
        next[row.id] = 'ok'
      } catch (e) {
        next[row.id] = e instanceof Error ? e.message : 'Failed'
      }
    }
    setResults(next)
    setSaving(false)

    // Re-baseline succeeded rows (core + metafields) so they no longer count as changed.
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
    setMf(prev => {
      const n = { ...prev }
      for (const id of Object.keys(next)) {
        if (next[id] === 'ok' && n[id]) {
          const init: Record<string, string> = {}
          for (const f of n[id].fields) init[`${f.def.namespace}.${f.def.key}`] = serializeMetafieldValue(f.def.type, f.value)
          n[id] = { ...n[id], initial: init }
        }
      }
      return n
    })
  }

  const colSpan = COLUMNS.length + 2

  return (
    <div className="space-y-5 pb-24">
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          icon={<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>}
        >
          All collections
        </Button>
        <div>
          <h1 className="text-xl font-semibold text-right" style={{ color: 'var(--text)' }}>Bulk edit</h1>
          <p className="text-xs text-right" style={{ color: 'var(--text3)' }}>{ids.length} collection{ids.length === 1 ? '' : 's'}</p>
        </div>
      </div>

      {loading && (
        <div className="rounded-2xl border p-4 space-y-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }} aria-hidden="true">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} width="100%" height="56px" borderRadius="12px" />
          ))}
        </div>
      )}
      {error && <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{error}</div>}

      {!loading && rows.length > 0 && (
        <div className="hidden md:block rounded-2xl border overflow-x-auto" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                <th className="text-left font-semibold text-xs uppercase tracking-wider px-3 py-3 sticky left-0 z-10" style={{ color: 'var(--text2)', background: 'var(--surface)' }}>Collection</th>
                {COLUMNS.map(col => (
                  <th key={col.field} className={`text-left font-semibold text-xs uppercase tracking-wider px-3 py-3 ${col.width}`} style={{ color: 'var(--text2)' }}>{col.label}</th>
                ))}
                <th className="px-3 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const status = results[row.id]
                const isOpen = expanded.has(row.id)
                return (
                  <Fragment key={row.id}>
                    <tr style={{ borderBottom: isOpen ? 'none' : '1px solid var(--border-soft)' }}>
                      <td className="px-3 py-2.5 sticky left-0 z-10 align-top" style={{ background: 'var(--surface)' }}>
                        <div className="flex items-center gap-2 min-w-[12rem]">
                          {row.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={cdnImg(row.image, 36)} width={36} height={36} alt="" loading="lazy" decoding="async" className="w-9 h-9 rounded-lg object-contain flex-shrink-0" style={{ background: 'var(--bg-muted)' }} />
                          ) : (
                            <div className="w-9 h-9 rounded-lg flex-shrink-0" style={{ background: 'var(--bg-muted)' }} />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold truncate" style={{ color: 'var(--text)' }}>{row.title}</p>
                            <p className="text-xs" style={{ color: 'var(--text3)' }}>{row.isSmart ? 'Smart' : 'Manual'}</p>
                          </div>
                        </div>
                      </td>
                      {COLUMNS.map(col => (
                        <td key={col.field} className="px-3 py-2.5 align-top">
                          <BulkEditorField
                            kind={col.kind}
                            value={val(row, col.field)}
                            widthClass={col.width}
                            aria-label={`${col.label}: ${row.title}`}
                            onChange={v => setVal(row.id, col.field, v)}
                          />
                        </td>
                      ))}
                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        <button onClick={() => toggleExpand(row.id)} className="inline-flex items-center gap-1 text-xs font-semibold transition-opacity hover:opacity-70" style={{ color: 'var(--text-link)' }}>
                          Metafields
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}><path d="m6 9 6 6 6-6" /></svg>
                        </button>
                        <button onClick={() => onOpenDetail({ id: row.id, title: row.title })} className="inline-flex items-center gap-1 text-xs mt-1 hover:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" style={{ color: 'var(--text3)' }}>Open full <ExternalLink className="w-3 h-3" /></button>
                        {status === 'ok' && <span className="flex items-center gap-1 text-xs mt-1" style={{ color: 'var(--success-text)' }}><Check className="w-3 h-3" /> saved</span>}
                        {status && status !== 'ok' && <span className="block text-xs mt-1" style={{ color: 'var(--error-text)' }}>{status}</span>}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr style={{ borderBottom: '1px solid var(--border-soft)' }}>
                        <td colSpan={colSpan} className="px-4 py-4" style={{ background: 'var(--bg-page-alt)' }}>
                          {mf[row.id]?.loading ? (
                            <p className="flex items-center gap-2 text-sm" style={{ color: 'var(--text3)' }}><Spinner size={14} /> Loading metafields…</p>
                          ) : mf[row.id] ? (
                            <MetafieldEditor
                              fields={mf[row.id].fields}
                              previews={mf[row.id].previews}
                              refLabels={mf[row.id].refLabels}
                              collectionTitle={row.title}
                              onFieldChange={(k, v) => mfFieldChange(row.id, k, v)}
                              onPreviews={p => mfSetPreviews(row.id, p)}
                            />
                          ) : null}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Mobile stacked cards */}
      {!loading && rows.length > 0 && (
        <div className="md:hidden space-y-3">
          {rows.map(row => {
            const status = results[row.id]
            const isOpen = expanded.has(row.id)
            return (
              <div key={row.id} className="rounded-2xl border p-3 space-y-3" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                {/* Header */}
                <div className="flex items-center gap-2">
                  {row.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cdnImg(row.image, 36)} width={36} height={36} alt="" loading="lazy" decoding="async" className="w-9 h-9 rounded-lg object-contain flex-shrink-0" style={{ background: 'var(--bg-muted)' }} />
                  ) : (
                    <div className="w-9 h-9 rounded-lg flex-shrink-0" style={{ background: 'var(--bg-muted)' }} />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold truncate text-sm" style={{ color: 'var(--text)' }}>{row.title}</p>
                    <p className="text-xs" style={{ color: 'var(--text3)' }}>{row.isSmart ? 'Smart' : 'Manual'}</p>
                  </div>
                </div>

                {/* Labeled fields */}
                <div className="space-y-2.5">
                  {COLUMNS.map(col => (
                    <div key={col.field}>
                      <label className="block text-xs font-semibold uppercase tracking-wide mb-1" style={{ color: 'var(--text2)' }}>{col.label}</label>
                      <BulkEditorField
                        kind={col.kind}
                        value={val(row, col.field)}
                        widthClass="w-full"
                        aria-label={`${col.label}: ${row.title}`}
                        onChange={v => setVal(row.id, col.field, v)}
                      />
                    </div>
                  ))}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-3 flex-wrap pt-1" style={{ borderTop: '1px solid var(--border-soft)' }}>
                  <button onClick={() => toggleExpand(row.id)} className="inline-flex items-center gap-1 text-xs font-semibold transition-opacity hover:opacity-70 pt-2" style={{ color: 'var(--text-link)' }}>
                    Metafields
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                  <button onClick={() => onOpenDetail({ id: row.id, title: row.title })} className="inline-flex items-center gap-1 text-xs pt-2 hover:opacity-70" style={{ color: 'var(--text3)' }}>Open full <ExternalLink className="w-3 h-3" /></button>
                  {status === 'ok' && <span className="inline-flex items-center gap-1 text-xs pt-2" style={{ color: 'var(--success-text)' }}><Check className="w-3 h-3" /> saved</span>}
                  {status && status !== 'ok' && <span className="inline-flex items-center text-xs pt-2" style={{ color: 'var(--error-text)' }}>{status}</span>}
                </div>

                {/* Metafields (expanded) */}
                {isOpen && (
                  <div className="rounded-xl p-3" style={{ background: 'var(--bg-page-alt)' }}>
                    {mf[row.id]?.loading ? (
                      <p className="flex items-center gap-2 text-sm" style={{ color: 'var(--text3)' }}><Spinner size={14} /> Loading metafields…</p>
                    ) : mf[row.id] ? (
                      <MetafieldEditor
                        fields={mf[row.id].fields}
                        previews={mf[row.id].previews}
                        refLabels={mf[row.id].refLabels}
                        collectionTitle={row.title}
                        onFieldChange={(k, v) => mfFieldChange(row.id, k, v)}
                        onPreviews={p => mfSetPreviews(row.id, p)}
                      />
                    ) : null}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Sticky save bar */}
      {!loading && rows.length > 0 && (
        <>
          <div className="fixed-bar-spacer" aria-hidden="true" />
          <div className="fixed bottom-0 left-0 right-0 z-30 border-t pb-safe" style={{ background: 'var(--bg-base)', borderColor: 'var(--border)' }}>
            <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center gap-2 sm:gap-3">
              <span className="text-xs" style={{ color: 'var(--text3)' }}>
                {changes.length > 0 ? `${changes.length} collection${changes.length === 1 ? '' : 's'} changed` : 'No changes'}
              </span>
              <Button
                className="ml-auto"
                onClick={() => setConfirmOpen(true)}
                loading={saving}
                disabled={changes.length === 0}
              >
                Save changes
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Confirmation dialog */}
      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Write to Shopify?" width={560}>
        <p className="text-sm" style={{ color: 'var(--text2)' }}>Updating {changes.length} collection{changes.length === 1 ? '' : 's'} in the live store.</p>
        <ul className="mt-3 max-h-60 overflow-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
          {changes.map(({ row, coreFields, mfChanged }) => (
            <li key={row.id} className="px-3 py-2 text-sm border-b last:border-b-0" style={{ borderColor: 'var(--border-soft)' }}>
              <span className="font-semibold" style={{ color: 'var(--text)' }}>{row.title}</span>
              <span className="ml-2 text-xs" style={{ color: 'var(--text3)' }}>
                {[...coreFields, ...(mfChanged.length ? [`${mfChanged.length} metafield${mfChanged.length === 1 ? '' : 's'}`] : [])].join(', ')}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2.5 mt-5">
          <Button variant="secondary" onClick={() => setConfirmOpen(false)} className="flex-1">Cancel</Button>
          <Button onClick={confirmSave} className="flex-1">Confirm &amp; write</Button>
        </div>
      </Modal>
    </div>
  )
}
