'use client'

import { useEffect, useState } from 'react'
import { ArrowLeft, ImagePlus, Tag } from 'lucide-react'
import { convertToWebP, fileToBase64 } from '@/lib/image-webp'
import { cdnImg } from '@/lib/cdn'
import { buildSmartPreviewRequest, type RuleInput } from '@/lib/collection-rules'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { useToast } from '@/components/ui/Toast'
import SmartRuleBuilder from './SmartRuleBuilder'
import ProductPicker, { ProductGrid, type PickedProduct } from './ProductPicker'

interface Props {
  onBack: () => void
  onCreated: (c: { id: string; title: string }) => void
}

type SmartPreviewState =
  | { status: 'message'; message: string }
  | { status: 'loading' }
  | { status: 'ready'; products: PickedProduct[] }
  | { status: 'error'; message: string }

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
  const [smartPreview, setSmartPreview] = useState<SmartPreviewState>({ status: 'message', message: 'Complete every condition to preview products.' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (mode !== 'smart') return
    const request = buildSmartPreviewRequest(matchAny, rules)
    if ('unavailable' in request) {
      setSmartPreview({ status: 'message', message: request.unavailable })
      return
    }

    const controller = new AbortController()
    setSmartPreview({ status: 'loading' })
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/shopify/search-products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
          signal: controller.signal,
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Product preview failed')
        const previewProducts = (data.products ?? []).map((p: { id: string; gid?: string; title: string; image: string | null }) => ({
          id: p.gid ?? `gid://shopify/Product/${p.id}`,
          title: p.title,
          image: p.image,
        }))
        setSmartPreview({ status: 'ready', products: previewProducts })
      } catch (err) {
        if (controller.signal.aborted) return
        setSmartPreview({ status: 'error', message: err instanceof Error ? err.message : 'Product preview failed' })
      }
    }, 350)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [matchAny, mode, rules])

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
    <section className="mx-auto w-full max-w-[1400px] space-y-4">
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
          <h2 className="truncate text-xl font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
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

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(300px,0.72fr)]">
        <section data-collection-summary className="solid-card overflow-hidden lg:col-start-1 lg:row-start-1">
          <div className="grid sm:grid-cols-[190px_minmax(0,1fr)]">
            <label
              className="group relative flex aspect-[4/3] min-h-48 cursor-pointer flex-col items-center justify-center overflow-hidden border-b p-4 text-center transition-colors hover:bg-[var(--bg-muted)] focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-inset sm:aspect-[3/4] sm:border-b-0 sm:border-r"
              style={{ background: 'var(--bg-muted)', borderColor: 'var(--border)', opacity: imageUploading ? 0.6 : 1 }}
            >
              {imageSrc ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cdnImg(imageSrc, 320)} alt="Collection preview" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-contain" />
                  <span className="relative rounded-lg border px-3 py-2 text-xs font-semibold opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-within:opacity-100" style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', color: 'var(--text)' }}>
                    {imageUploading ? 'Uploading…' : 'Replace image'}
                  </span>
                </>
              ) : (
                <>
                  <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full" style={{ background: 'var(--surface2)', color: 'var(--text2)' }}>
                    <ImagePlus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>{imageUploading ? 'Uploading…' : 'Add image'}</span>
                  <span className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text3)' }}>Click to upload · converted to WebP</span>
                </>
              )}
              <input type="file" accept="image/*" className="sr-only" onChange={handleImage} disabled={imageUploading} />
            </label>

            <div className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text2)' }} htmlFor="col-title">Title</label>
                <Input
                  id="col-title"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="e.g. Men Airy Linen Long Kurtas"
                  invalid={!!error && !title.trim()}
                  className="text-lg font-semibold"
                  autoFocus
                />
              </div>
              <div className="flex-1">
                <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text2)' }} htmlFor="col-desc">
                  Description <span className="font-normal" style={{ color: 'var(--text3)' }}>(optional)</span>
                </label>
                <Textarea
                  id="col-desc"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  rows={4}
                  placeholder="Tell customers about this collection, its theme, or what makes it special."
                />
              </div>
              <p className="text-xs" style={{ color: 'var(--text3)' }}>Draft · {mode === 'manual' ? 'Manual' : 'Smart'} collection</p>
            </div>
          </div>
        </section>

        <section className="solid-card p-4 lg:col-start-2 lg:row-start-1" aria-labelledby="collection-products-title">
          <div className="flex items-center justify-between gap-3">
            <h3 id="collection-products-title" className="flex items-center gap-2 text-base font-semibold" style={{ color: 'var(--text)' }}>
              <Tag className="h-5 w-5" aria-hidden="true" />
              Products
            </h3>
            <Select
              value={mode}
              onChange={e => setMode(e.target.value as 'manual' | 'smart')}
              aria-label="Product assignment mode"
              className="w-auto min-w-28"
            >
              <option value="manual">Manual</option>
              <option value="smart">Smart</option>
            </Select>
          </div>

          {mode === 'smart' ? (
            <div className="mt-4">
              <SmartRuleBuilder matchAny={matchAny} rules={rules} onMatchAnyChange={setMatchAny} onRulesChange={setRules} />
            </div>
          ) : (
            <div className="mt-4 rounded-xl border p-3" style={{ borderColor: 'var(--border)' }}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium" style={{ color: 'var(--text2)' }}>Add products manually</span>
                <span className="rounded-lg px-2 py-1 text-xs tabular-nums" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>{products.length}</span>
              </div>
            </div>
          )}
        </section>

        <section data-collection-products className="solid-card overflow-hidden lg:col-start-1 lg:row-start-2">
          <header className="flex items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold" style={{ color: 'var(--text)' }}>Collection items</h3>
              {mode === 'manual' ? (
                <span className="rounded-lg px-2 py-1 text-xs tabular-nums" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>{products.length}</span>
              ) : smartPreview.status === 'ready' ? (
                <span className="rounded-lg px-2 py-1 text-xs tabular-nums" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>{smartPreview.products.length}</span>
              ) : null}
            </div>
            <span className="hidden text-xs sm:block" style={{ color: 'var(--text3)' }}>{mode === 'manual' ? 'Manual selection' : 'Automatic rules'}</span>
          </header>
          <div className="p-4 sm:p-5">
            {mode === 'manual' ? (
              <ProductPicker selected={products} onChange={setProducts} />
            ) : smartPreview.status === 'ready' && smartPreview.products.length > 0 ? (
              <ProductGrid products={smartPreview.products} />
            ) : smartPreview.status === 'loading' ? (
              <div className="flex min-h-48 items-center justify-center text-sm" style={{ color: 'var(--text3)' }} role="status">Finding matching products…</div>
            ) : (
              <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed px-6 text-center" style={{ borderColor: 'var(--border-mid)' }}>
                <Tag className="mb-3 h-6 w-6" style={{ color: 'var(--text3)' }} aria-hidden="true" />
                <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                  {smartPreview.status === 'ready' ? 'No products match these conditions' : 'Product preview unavailable'}
                </p>
                <p className="mt-1 max-w-sm text-xs" style={{ color: smartPreview.status === 'error' ? 'var(--error-text)' : 'var(--text3)' }} role={smartPreview.status === 'error' ? 'alert' : undefined}>
                  {smartPreview.status === 'ready'
                    ? 'Change the conditions to find matching products.'
                    : smartPreview.message}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </section>
  )
}
