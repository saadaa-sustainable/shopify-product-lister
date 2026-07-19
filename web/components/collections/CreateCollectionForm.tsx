'use client'

import { useState } from 'react'
import { ArrowLeft, ImagePlus, Search } from 'lucide-react'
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
    <section className="mx-auto w-full max-w-[1280px] space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-[var(--surface2)]"
            style={{ color: 'var(--text2)' }}
            aria-label="Back to collection list"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <h2 className="truncate text-xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
            New collection
          </h2>
        </div>
        <Button
          variant="primary"
          size="md"
          className="w-full sm:w-auto"
          onClick={submit}
          disabled={saving || imageUploading}
          loading={saving}
        >
          {saving ? 'Creating…' : 'Create collection'}
        </Button>
      </header>

      {error && (
        <div className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }} role="alert">
          {error}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,0.82fr)]">
          <section className="solid-card space-y-5 p-4 sm:p-5 lg:col-start-1 lg:row-start-1">
            <h3 className="text-base font-bold" style={{ color: 'var(--text)' }}>Collection details</h3>

            <div>
              <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text2)' }} htmlFor="col-title">
                Title
              </label>
              <Input
                id="col-title"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Men Airy Linen Long Kurtas"
                invalid={!!error && !title.trim()}
                autoFocus
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text2)' }} htmlFor="col-desc">
                Description <span className="font-normal" style={{ color: 'var(--text3)' }}>(optional)</span>
              </label>
              <Textarea
                id="col-desc"
                value={description}
                onChange={e => setDescription(e.target.value)}
                rows={5}
                placeholder="Tell customers about this collection, its theme, or what makes it special."
              />
            </div>
          </section>

          <section className="solid-card p-4 sm:p-5 lg:col-start-2 lg:row-start-1" aria-labelledby="collection-type-title">
            <h3 id="collection-type-title" className="text-base font-bold" style={{ color: 'var(--text)' }}>Collection type</h3>
            <div className="mt-3" role="radiogroup" aria-labelledby="collection-type-title">
              <label className="flex cursor-pointer gap-3 py-3 first:pt-0">
                <input
                  type="radio"
                  name="collection-type"
                  value="manual"
                  checked={mode === 'manual'}
                  onChange={() => setMode('manual')}
                  className="mt-0.5 h-4 w-4 shrink-0"
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span>
                  <span className="block text-sm font-semibold" style={{ color: 'var(--text)' }}>Manual collection</span>
                  <span className="mt-1 block text-xs leading-relaxed" style={{ color: 'var(--text3)' }}>Choose the products to add and update the collection yourself.</span>
                </span>
              </label>
              <label className="flex cursor-pointer gap-3 border-t py-3 last:pb-0" style={{ borderColor: 'var(--border)' }}>
                <input
                  type="radio"
                  name="collection-type"
                  value="smart"
                  checked={mode === 'smart'}
                  onChange={() => setMode('smart')}
                  className="mt-0.5 h-4 w-4 shrink-0"
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span>
                  <span className="block text-sm font-semibold" style={{ color: 'var(--text)' }}>Smart collection</span>
                  <span className="mt-1 block text-xs leading-relaxed" style={{ color: 'var(--text3)' }}>Add products automatically when they match the conditions you set.</span>
                </span>
              </label>
            </div>
          </section>

          <section className="solid-card space-y-4 p-4 sm:p-5 lg:col-start-1 lg:row-start-2">
            <div>
              <h3 className="text-base font-bold" style={{ color: 'var(--text)' }}>
                {mode === 'manual' ? 'Products' : 'Conditions'}
              </h3>
              <p className="mt-1 text-sm" style={{ color: 'var(--text3)' }}>
                {mode === 'manual'
                  ? 'Search for products and add them to this collection.'
                  : 'Products are added automatically when they match these conditions.'}
              </p>
            </div>

            {mode === 'smart' ? (
              <div className="rounded-xl border p-3 sm:p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface2)' }}>
                <SmartRuleBuilder matchAny={matchAny} rules={rules} onMatchAnyChange={setMatchAny} onRulesChange={setRules} />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed p-4 sm:p-6" style={{ borderColor: 'var(--border-mid)' }}>
                {products.length === 0 && (
                  <div className="mb-5 text-center">
                    <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full" style={{ background: 'var(--surface2)', color: 'var(--text2)' }}>
                      <Search className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>Find products to add</p>
                    <p className="mt-1 text-xs" style={{ color: 'var(--text3)' }}>Search by product title to build this collection.</p>
                  </div>
                )}
                <ProductPicker selected={products} onChange={setProducts} />
              </div>
            )}
          </section>

          <section className="solid-card space-y-4 p-4 sm:p-5 lg:col-start-2 lg:row-start-2">
            <h3 className="text-base font-bold" style={{ color: 'var(--text)' }}>Collection image</h3>
            <label
              className="group relative flex aspect-[16/9] min-h-52 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed p-5 text-center transition-colors hover:bg-[var(--surface2)] focus-within:ring-2 focus-within:ring-[var(--accent)] focus-within:ring-offset-2 lg:aspect-square"
              style={{ borderColor: 'var(--border-mid)', opacity: imageUploading ? 0.6 : 1 }}
            >
              {imageSrc ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cdnImg(imageSrc, 420)} alt="Collection preview" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                  <span className="relative rounded-lg px-3 py-2 text-sm font-semibold shadow-sm" style={{ background: 'var(--glass-bg)', color: 'var(--text)' }}>
                    {imageUploading ? 'Uploading…' : 'Replace image'}
                  </span>
                </>
              ) : (
                <>
                  <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full" style={{ background: 'var(--surface2)', color: 'var(--text2)' }}>
                    <ImagePlus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>{imageUploading ? 'Uploading…' : 'Add image'}</span>
                  <span className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text3)' }}>Choose an image to upload. It will be converted to WebP.</span>
                </>
              )}
              <input type="file" accept="image/*" className="sr-only" onChange={handleImage} disabled={imageUploading} />
            </label>
          </section>
      </div>
    </section>
  )
}
