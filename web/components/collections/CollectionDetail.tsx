'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import type { CollectionDetail as CollectionDetailData, CollectionMetafieldValue } from '@/lib/shopify-client'
import type { CollectionMetafieldDef } from '@/lib/collection-metafields'
import { parseMetafieldValue, serializeMetafieldValue } from '@/lib/collection-metafields'
import MetafieldEditor, { type FieldState } from './MetafieldEditor'

interface Props {
  id: string
  title: string
  onBack: () => void
}

const STORE_DOMAIN = 'saadaa.in'
const ADMIN_STORE = 'saadaa-design'

function numericId(gid: string): string {
  return gid.split('/').pop() ?? gid
}

export default function CollectionDetail({ id, title, onBack }: Props) {
  const [collection, setCollection] = useState<CollectionDetailData | null>(null)
  const [fields, setFields] = useState<FieldState[]>([])
  const [initial, setInitial] = useState<Record<string, string>>({})
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/shopify/collections/${encodeURIComponent(id)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Load failed')
      const col: CollectionDetailData = data.collection
      const defs: CollectionMetafieldDef[] = data.definitions
      setCollection(col)

      const existing = new Map(col.metafields.map(m => [`${m.namespace}.${m.key}`, m]))
      const initialFields: FieldState[] = defs.map(def => {
        const cur = existing.get(`${def.namespace}.${def.key}`)
        return { def, value: parseMetafieldValue(def.type, cur?.value ?? null) as string | string[] }
      })
      setFields(initialFields)
      // Snapshot serialized values to detect changes later.
      const snap: Record<string, string> = {}
      for (const f of initialFields) snap[`${f.def.namespace}.${f.def.key}`] = serializeMetafieldValue(f.def.type, f.value)
      setInitial(snap)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Load failed')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { load() }, [load])

  function onFieldChange(key: string, value: string | string[]) {
    setSaved(false)
    setFields(prev => prev.map(f => `${f.def.namespace}.${f.def.key}` === key ? { ...f, value } : f))
  }

  // Fields whose serialized value differs from the loaded snapshot AND are non-empty.
  const changed = useMemo(() => {
    return fields
      .map(f => ({ f, value: serializeMetafieldValue(f.def.type, f.value), key: `${f.def.namespace}.${f.def.key}` }))
      .filter(x => x.value !== (initial[x.key] ?? '') && x.value !== '' && x.value !== '[]')
  }, [fields, initial])

  async function confirmSave() {
    setConfirmOpen(false)
    setSaving(true)
    setError(null)
    try {
      const metafields: CollectionMetafieldValue[] = changed.map(x => ({
        namespace: x.f.def.namespace,
        key: x.f.def.key,
        type: x.f.def.type,
        value: x.value,
      }))
      const res = await fetch('/api/shopify/collections/metafields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collectionId: id, collectionTitle: collection?.title ?? title, metafields }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Save failed')
      setSaved(true)
      // Re-baseline so the same edit isn't re-offered.
      setInitial(prev => { const next = { ...prev }; for (const x of changed) next[x.key] = x.value; return next })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const liveUrl = collection ? `https://${STORE_DOMAIN}/collections/${collection.handle}` : '#'
  const adminUrl = collection ? `https://admin.shopify.com/store/${ADMIN_STORE}/collections/${numericId(collection.id)}` : '#'

  return (
    <div className="space-y-5 pb-24">
      {/* Top bar */}
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium transition-colors hover:opacity-70" style={{ color: 'var(--text2)' }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
        All collections
      </button>

      {loading && (
        <div className="rounded-2xl border p-8 text-sm animate-pulse" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text3)' }}>Loading collection…</div>
      )}
      {error && !saving && (
        <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{error}</div>
      )}

      {!loading && collection && (
        <>
          {/* Bento: summary + products */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Summary tile */}
            <div className="lg:col-span-1 rounded-2xl border overflow-hidden flex flex-col" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
              <div className="aspect-[16/10] relative" style={{ background: 'var(--bg-muted)' }}>
                {collection.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={collection.image} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--text3)' }}>
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /></svg>
                  </div>
                )}
                <span className="absolute top-3 left-3 text-[11px] font-semibold px-2 py-1 rounded-full backdrop-blur" style={{ background: 'var(--accent-warm-tint)', color: 'var(--text)' }}>
                  {collection.isSmart ? 'Smart' : 'Manual'}
                </span>
              </div>
              <div className="p-4 flex-1 flex flex-col">
                <h2 className="font-bold text-lg leading-tight" style={{ color: 'var(--text)' }}>{collection.title}</h2>
                <p className="text-xs mt-1" style={{ color: 'var(--text3)' }}>{collection.productsCount} products · /{collection.handle}</p>
                <div className="flex gap-2 mt-auto pt-4">
                  <a href={liveUrl} target="_blank" rel="noreferrer" className="flex-1 text-center text-xs font-semibold py-2 rounded-lg border transition-colors hover:opacity-80" style={{ borderColor: 'var(--border-mid)', color: 'var(--text2)' }}>View on store</a>
                  <a href={adminUrl} target="_blank" rel="noreferrer" className="flex-1 text-center text-xs font-semibold py-2 rounded-lg transition-colors hover:opacity-90" style={{ background: 'var(--accent-soft)', color: 'var(--text)' }}>Edit in Shopify</a>
                </div>
              </div>
            </div>

            {/* Products tile */}
            <div className="lg:col-span-2 rounded-2xl border p-4 sm:p-5" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
              <div className="flex items-baseline justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text2)' }}>Products in this collection</h3>
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--text3)' }}>{collection.productsCount} total</span>
              </div>
              {collection.products.length === 0 ? (
                <p className="text-sm py-6 text-center" style={{ color: 'var(--text3)' }}>No products in this collection.</p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {collection.products.map(p => (
                    <a
                      key={p.id}
                      href={`https://admin.shopify.com/store/${ADMIN_STORE}/products/${numericId(p.id)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="group block"
                      title={p.title}
                    >
                      <div className="aspect-square rounded-lg overflow-hidden relative" style={{ background: 'var(--bg-muted)' }}>
                        {p.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image} alt={p.title} className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px]" style={{ color: 'var(--text3)' }}>no image</div>
                        )}
                        <span
                          className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2"
                          style={{
                            background: p.status === 'ACTIVE' ? '#16a34a' : p.status === 'DRAFT' ? 'var(--accent-sand)' : 'var(--text3)',
                            ['--tw-ring-color' as string]: 'var(--surface)',
                            boxShadow: '0 0 0 2px var(--surface)',
                          }}
                          title={p.status}
                        />
                      </div>
                      <p className="text-[11px] mt-1 leading-tight line-clamp-2 transition-colors group-hover:opacity-100" style={{ color: 'var(--text2)' }}>{p.title}</p>
                    </a>
                  ))}
                  {collection.productsCount > collection.products.length && (
                    <div className="aspect-square rounded-lg flex items-center justify-center text-xs font-semibold" style={{ background: 'var(--bg-muted)', color: 'var(--text3)' }}>
                      +{collection.productsCount - collection.products.length}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Metafields panel */}
          <div className="rounded-2xl border p-4 sm:p-6" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
            <div className="flex items-baseline justify-between mb-5">
              <h3 className="font-bold text-base" style={{ color: 'var(--text)' }}>Metafields</h3>
              {changed.length > 0 && (
                <span className="text-xs font-medium px-2 py-1 rounded-full" style={{ background: 'var(--accent-warm-tint)', color: 'var(--text)' }}>
                  {changed.length} unsaved
                </span>
              )}
            </div>
            <MetafieldEditor fields={fields} previews={previews} onFieldChange={onFieldChange} onPreviews={setPreviews} />
          </div>
        </>
      )}

      {/* Sticky save bar */}
      {!loading && collection && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t backdrop-blur" style={{ background: 'color-mix(in srgb, var(--bg-base) 88%, transparent)', borderColor: 'var(--border)' }}>
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
            <span className="text-xs" style={{ color: 'var(--text3)' }}>
              {changed.length > 0 ? `${changed.length} field${changed.length === 1 ? '' : 's'} ready to write` : saved ? 'All changes saved' : 'No changes'}
            </span>
            {saved && (
              <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: '#16a34a' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                Saved
              </span>
            )}
            <button
              onClick={() => setConfirmOpen(true)}
              disabled={saving || changed.length === 0}
              className="ml-auto px-5 py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed enabled:hover:brightness-105 active:scale-[0.98]"
              style={{ background: 'var(--accent)', color: 'var(--text-primary)' }}
            >
              {saving ? 'Saving…' : 'Save metafields'}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation modal — writes to Shopify only after explicit confirm */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setConfirmOpen(false)}>
          <div className="w-full max-w-md rounded-2xl border p-5 sm:p-6" style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-xl)' }} onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-base" style={{ color: 'var(--text)' }}>Write to Shopify?</h3>
            <p className="text-sm mt-1" style={{ color: 'var(--text2)' }}>
              This updates {changed.length} metafield{changed.length === 1 ? '' : 's'} on <span className="font-semibold" style={{ color: 'var(--text)' }}>{collection?.title}</span> in the live store.
            </p>
            <ul className="mt-3 max-h-44 overflow-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
              {changed.map(x => (
                <li key={x.key} className="px-3 py-2 text-sm flex items-center justify-between gap-2 border-b last:border-b-0" style={{ borderColor: 'var(--border-soft)' }}>
                  <span style={{ color: 'var(--text)' }}>{x.f.def.name}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0" style={{ background: 'var(--accent-soft)', color: 'var(--text2)' }}>{x.f.def.type.replace('_field', '').replace('list.', '[]')}</span>
                </li>
              ))}
            </ul>
            <div className="flex gap-2.5 mt-5">
              <button onClick={() => setConfirmOpen(false)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold border transition-colors hover:opacity-80" style={{ borderColor: 'var(--border-mid)', color: 'var(--text2)' }}>Cancel</button>
              <button onClick={confirmSave} className="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] hover:brightness-105" style={{ background: 'var(--accent)', color: 'var(--text-primary)' }}>Confirm &amp; write</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
