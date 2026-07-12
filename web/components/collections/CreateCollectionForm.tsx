'use client'

import { useState } from 'react'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { cdnImg } from '@/lib/cdn'
import { type RuleInput } from '@/lib/collection-rules'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Textarea } from '@/components/ui/Textarea'
import { useToast } from '@/components/ui/Toast'
import SmartRuleBuilder from './SmartRuleBuilder'
import ProductPicker, { type PickedProduct } from './ProductPicker'

interface Props {
  onBack: () => void
  onCreated: (c: { id: string; title: string }) => void
}

export default function CreateCollectionForm({ onBack, onCreated }: Props) {
  const toast = useToast()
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
        setError('Image is still processing on Shopify. Wait a moment and re-upload before creating, or create without it and add the image later.')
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
      toast.show('Collection created', { tone: 'success' })
      onCreated({ id: json.id, title: title.trim() })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Create failed'
      setError(msg)
      toast.show(msg, { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="rounded-xl border p-4 sm:p-6 space-y-5"
      style={{ background: 'var(--bg-white)', borderColor: 'var(--border-primary)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-base" style={{ color: 'var(--text)' }}>New collection</h2>
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium transition-colors hover:opacity-70"
          style={{ color: 'var(--text3)' }}
          aria-label="Back to collection list"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          Back
        </button>
      </div>

      {/* Title */}
      <div>
        <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text2)' }} htmlFor="col-title">
          Title
        </label>
        <Input
          id="col-title"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="e.g. Summer Dresses"
          invalid={!!error && !title.trim()}
          autoFocus
        />
      </div>

      {/* Description */}
      <div>
        <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text2)' }} htmlFor="col-desc">
          Description
        </label>
        <Textarea
          id="col-desc"
          value={description}
          onChange={e => setDescription(e.target.value)}
          rows={3}
          placeholder="Optional collection description…"
        />
      </div>

      {/* Image upload */}
      <div>
        <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text2)' }}>
          Collection image <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(auto-converted to WebP)</span>
        </label>
        <div className="flex items-center gap-3">
          {imageSrc && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cdnImg(imageSrc, 56)} width={56} height={56} alt="" loading="lazy" decoding="async" className="w-14 h-14 rounded-lg object-cover" />
          )}
          <label
          className="inline-flex min-h-11 items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium cursor-pointer transition-colors hover:bg-[var(--bg-muted)] focus-within:ring-2 focus-within:ring-[var(--ring)]"
          style={{ borderColor: 'var(--border-control)', color: 'var(--text2)', opacity: imageUploading ? 0.6 : 1 }}
          >
            {imageUploading ? 'Uploading…' : imageSrc ? 'Replace image' : 'Upload image'}
            <input type="file" accept="image/*" className="sr-only" onChange={handleImage} disabled={imageUploading} />
          </label>
        </div>
      </div>

      {/* Smart / manual mode toggle */}
      <div>
        <p className="text-xs font-semibold mb-1.5" style={{ color: 'var(--text2)' }}>Collection type</p>
        <div className="flex gap-2">
          {(['manual', 'smart'] as const).map(m => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
          className="flex-1 py-2 rounded-lg text-sm font-semibold border transition-[transform,opacity] active:scale-[0.98]"
          style={
            mode === m
                  ? { background: 'var(--text-primary)', color: 'var(--primary-foreground)', borderColor: 'var(--text-primary)' }
                  : { background: 'var(--bg-white)', color: 'var(--text2)', borderColor: 'var(--border-primary)' }
          }
              aria-pressed={mode === m}
            >
              {m === 'manual' ? 'Manual' : 'Smart'}
            </button>
          ))}
        </div>
      </div>

      {/* Mode-specific content */}
      {mode === 'smart' ? (
        <SmartRuleBuilder matchAny={matchAny} rules={rules} onMatchAnyChange={setMatchAny} onRulesChange={setRules} />
      ) : (
        <div>
          <p className="text-xs font-semibold mb-1.5" style={{ color: 'var(--text2)' }}>Products</p>
          <ProductPicker selected={products} onChange={setProducts} />
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="px-3 py-2 rounded-lg text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }} role="alert">
          {error}
        </div>
      )}

      {/* Submit — primary, full-width, spatially separated */}
      <Button
        variant="primary"
        size="md"
        className="w-full"
        onClick={submit}
        disabled={saving || imageUploading}
        loading={saving}
      >
        {saving ? 'Creating…' : 'Create collection'}
      </Button>
    </div>
  )
}
