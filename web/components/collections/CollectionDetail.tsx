'use client'

import { useState, useEffect, useCallback } from 'react'
import type { CollectionDetail as CollectionDetailData, CollectionMetafieldValue } from '@/lib/shopify-client'
import type { CollectionMetafieldDef } from '@/lib/collection-metafields'
import { parseMetafieldValue, serializeMetafieldValue } from '@/lib/collection-metafields'
import MetafieldEditor, { type FieldState } from './MetafieldEditor'

interface Props {
  id: string
  title: string
  onBack: () => void
}

export default function CollectionDetail({ id, title, onBack }: Props) {
  const [collection, setCollection] = useState<CollectionDetailData | null>(null)
  const [fields, setFields] = useState<FieldState[]>([])
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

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
      const initial: FieldState[] = defs.map(def => {
        const cur = existing.get(`${def.namespace}.${def.key}`)
        return { def, value: parseMetafieldValue(def.type, cur?.value ?? null) as string | string[] }
      })
      setFields(initial)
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

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const metafields: CollectionMetafieldValue[] = fields.map(f => ({
        namespace: f.def.namespace,
        key: f.def.key,
        type: f.def.type,
        value: serializeMetafieldValue(f.def.type, f.value),
      })).filter(m => m.value !== '' && m.value !== '[]') // skip empties

      const res = await fetch('/api/shopify/collections/metafields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collectionId: id, collectionTitle: collection?.title ?? title, metafields }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Save failed')
      setSaved(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} className="text-sm font-medium flex-shrink-0" style={{ color: 'var(--text3)' }}>← Back</button>
          <h2 className="font-bold text-base truncate" style={{ color: 'var(--text)' }}>{collection?.title ?? title}</h2>
          {collection && (
            <span className="text-[11px] px-1.5 py-0.5 rounded flex-shrink-0" style={{ background: 'var(--surface2)', color: 'var(--text3)' }}>{collection.isSmart ? 'Smart' : 'Manual'}</span>
          )}
        </div>
      </div>

      {loading && <p className="text-sm" style={{ color: 'var(--text3)' }}>Loading…</p>}
      {error && <div className="px-3 py-2 rounded-lg text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>{error}</div>}

      {!loading && collection && (
        <div className="rounded-xl border p-4 sm:p-6 space-y-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
          <h3 className="font-semibold text-sm" style={{ color: 'var(--text2)' }}>Metafields</h3>
          <MetafieldEditor fields={fields} previews={previews} onFieldChange={onFieldChange} onPreviews={setPreviews} />

          <div className="flex items-center gap-3 pt-2">
            <button onClick={save} disabled={saving} className="px-4 py-2.5 rounded-lg text-white text-sm font-semibold" style={{ background: 'var(--accent)', opacity: saving ? 0.6 : 1 }}>
              {saving ? 'Saving…' : 'Save metafields'}
            </button>
            {saved && <span className="text-sm" style={{ color: '#059669' }}>✓ Saved</span>}
          </div>
        </div>
      )}
    </div>
  )
}
