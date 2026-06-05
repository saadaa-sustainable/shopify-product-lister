'use client'

import { useState } from 'react'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { type RuleInput } from '@/lib/collection-rules'
import SmartRuleBuilder from './SmartRuleBuilder'
import ProductPicker, { type PickedProduct } from './ProductPicker'

interface Props {
  onBack: () => void
  onCreated: (c: { id: string; title: string }) => void
}

export default function CreateCollectionForm({ onBack, onCreated }: Props) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [imageSrc, setImageSrc] = useState<string | null>(null)
  const [imageUploading, setImageUploading] = useState(false)
  const [mode, setMode] = useState<'manual' | 'smart'>('manual')
  const [matchAny, setMatchAny] = useState(false)
  const [rules, setRules] = useState<RuleInput[]>([{ column: 'TAG', relation: 'EQUALS', condition: '' }])
  const [products, setProducts] = useState<PickedProduct[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImageUploading(true)
    setError(null)
    try {
      const { blob, filename } = await convertToWebP(file)
      const data = await fileToBase64(blob)
      const res = await fetch('/api/shopify/collections/upload-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename, mimeType: 'image/webp', data }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Image upload failed')
      // collectionCreate needs the CDN URL as image.src. If Shopify is still
      // processing the file (poll timed out → empty url), don't silently drop it.
      if (!json.url) {
        setImageSrc(null)
        setError('Image is still processing on Shopify — wait a moment and re-upload before creating, or create without it and add the image later.')
        return
      }
      setImageSrc(json.url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed')
    } finally {
      setImageUploading(false)
    }
  }

  async function submit() {
    if (!title.trim()) { setError('Title is required'); return }
    setSaving(true)
    setError(null)
    try {
      const body = {
        title: title.trim(),
        descriptionHtml: description ? `<p>${description}</p>` : undefined,
        imageSrc,
        mode,
        matchAny,
        rules: mode === 'smart' ? rules : undefined,
        productIds: mode === 'manual' ? products.map(p => p.id) : undefined,
      }
      const res = await fetch('/api/shopify/collections/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Create failed')
      onCreated({ id: json.id, title: title.trim() })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed')
    } finally {
      setSaving(false)
    }
  }

  const field = { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }

  return (
    <div className="rounded-xl sm:rounded-2xl border p-4 sm:p-6 space-y-4" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-base" style={{ color: 'var(--text)' }}>New collection</h2>
        <button onClick={onBack} className="text-sm font-medium" style={{ color: 'var(--text3)' }}>← Back</button>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>Title</label>
        <input value={title} onChange={e => setTitle(e.target.value)} className="w-full px-3 py-2.5 rounded-lg border text-sm" style={field} />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>Description</label>
        <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} className="w-full px-3 py-2.5 rounded-lg border text-sm" style={field} />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>Collection image (auto-converted to WebP)</label>
        <div className="flex items-center gap-3">
          {imageSrc && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageSrc} alt="" className="w-14 h-14 rounded-lg object-cover" />
          )}
          <label className="px-3 py-2 rounded-lg border text-sm cursor-pointer" style={{ borderColor: 'var(--border2)', color: 'var(--text2)' }}>
            {imageUploading ? 'Uploading…' : imageSrc ? 'Replace image' : 'Upload image'}
            <input type="file" accept="image/*" className="hidden" onChange={handleImage} disabled={imageUploading} />
          </label>
        </div>
      </div>

      {/* Smart / manual toggle */}
      <div className="flex gap-2">
        {(['manual', 'smart'] as const).map(m => (
          <button key={m} type="button" onClick={() => setMode(m)} className="flex-1 py-2 rounded-lg text-sm font-semibold border transition"
            style={mode === m ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : { background: 'var(--surface2)', color: 'var(--text2)', borderColor: 'var(--border2)' }}>
            {m === 'manual' ? 'Manual' : 'Smart'}
          </button>
        ))}
      </div>

      {mode === 'smart' ? (
        <SmartRuleBuilder matchAny={matchAny} rules={rules} onMatchAnyChange={setMatchAny} onRulesChange={setRules} />
      ) : (
        <div>
          <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text2)' }}>Products</label>
          <ProductPicker selected={products} onChange={setProducts} />
        </div>
      )}

      {error && <div className="px-3 py-2 rounded-lg text-sm" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--error)' }}>{error}</div>}

      <button onClick={submit} disabled={saving || imageUploading} className="w-full py-2.5 rounded-lg text-white text-sm font-semibold" style={{ background: 'var(--accent)', opacity: saving || imageUploading ? 0.6 : 1 }}>
        {saving ? 'Creating…' : 'Create collection'}
      </button>
    </div>
  )
}
