'use client'

import { useCallback, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Search, X } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import { MAX_SLOTS, type BundleChoice } from '@/lib/bundles'

const STORE_ADMIN = 'https://admin.shopify.com/store/saadaa-design'
const SLOT_OPTIONS = [2, 3, 4, 5, 6]

interface SourceProduct {
  handle: string
  title: string
  colour: string
  image: string | null
  status: string
  totalInventory: number | null
}

interface CreatedResult {
  metaobject: { id: string; handle: string }
  product: { id: string; handle: string; title: string }
  warnings: string[]
}

export default function BundleCreator({ onCreated }: { onCreated: () => void }) {
  const toast = useToast()

  const [title, setTitle] = useState('')
  const [slotCount, setSlotCount] = useState(5)
  const [family, setFamily] = useState('')
  const [price, setPrice] = useState('')
  const [compareAt, setCompareAt] = useState('')
  const [offerId, setOfferId] = useState('')

  const [tag, setTag] = useState('')
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState<SourceProduct[] | null>(null)
  // handle -> colour label; presence in the map means "chosen".
  const [picked, setPicked] = useState<Record<string, string>>({})

  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<CreatedResult | null>(null)

  const choices: BundleChoice[] = useMemo(
    () => Object.entries(picked).map(([handle, color]) => ({ handle, color })),
    [picked],
  )

  const search = useCallback(async () => {
    const term = tag.trim()
    if (!term) return
    setSearching(true)
    try {
      const res = await fetch(`/api/shopify/bundles/source?tag=${encodeURIComponent(term)}&q=`)
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setFound(data.products)
      if (data.products.length === 0) {
        toast.show(`No active products carry the tag "${term}".`, { tone: 'error' })
      }
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Search failed', { tone: 'error' })
    } finally {
      setSearching(false)
    }
  }, [tag, toast])

  const toggle = useCallback((p: SourceProduct) => {
    setPicked(prev => {
      const next = { ...prev }
      if (next[p.handle] !== undefined) delete next[p.handle]
      else next[p.handle] = p.colour
      return next
    })
  }, [])

  const submit = useCallback(async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/shopify/bundles/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, slotCount, choices, price, compareAtPrice: compareAt, offerId, family }),
      })
      const data = await res.json()
      if (!res.ok || data.error) throw new Error(data.error ?? 'Create failed')
      setResult(data)
      toast.show(`Created "${title}" as a draft.`, { tone: 'success' })
      onCreated()
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Create failed', { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }, [title, slotCount, choices, price, compareAt, offerId, family, toast, onCreated])

  const problems = useMemo(() => {
    const out: string[] = []
    if (!title.trim()) out.push('Give the bundle a name.')
    if (choices.length < 2) out.push('Choose at least two products.')
    if (!/^\d+(\.\d{1,2})?$/.test(price)) out.push('Enter a price.')
    if (choices.length > 0 && choices.length < slotCount) {
      out.push(`Only ${choices.length} colours for ${slotCount} slots — a shopper cannot fill every slot with a different colour.`)
    }
    return out
  }, [title, choices, price, slotCount])

  if (result) {
    return (
      <div className="rounded-[10px] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 size={18} className="mt-0.5 flex-none text-[var(--success-mid,#16a34a)]" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{result.product.title} created as a draft</h3>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              Combo <code className="font-mono text-[11.5px]">{result.metaobject.handle}</code> with {slotCount} slots,
              wired to the product. Review it in Shopify, then publish when you are happy.
            </p>
            {result.warnings.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {result.warnings.map(w => (
                  <li key={w} className="flex items-start gap-2 text-[13px] text-[var(--warning-strong,#92400e)]">
                    <AlertTriangle size={14} className="mt-0.5 flex-none" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-3">
              <a
                href={`${STORE_ADMIN}/products/${result.product.id.split('/').pop()}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--text-primary)] underline-offset-2 hover:underline"
              >
                Open the product <ExternalLink size={12} className="opacity-60" />
              </a>
              <button
                type="button"
                onClick={() => { setResult(null); setPicked({}); setTitle(''); setPrice(''); setCompareAt(''); setOfferId('') }}
                className="text-[13px] font-semibold text-[var(--text-secondary)] underline-offset-2 hover:underline"
              >
                Create another
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5 rounded-[10px] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5">
      {/* Identity */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bundle name" hint="Shown on the product page">
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Pick Any 5 Cotton Pant"
            className={inputCls}
          />
        </Field>
        <Field label="Family" hint="Used for the merchandising tag, e.g. cotton pant">
          <input value={family} onChange={e => setFamily(e.target.value)} placeholder="cotton pant" className={inputCls} />
        </Field>
      </div>

      {/* Slots */}
      <Field label="How many does the shopper pick?" hint="Each slot offers the same list of colours">
        <div className="flex flex-wrap gap-2">
          {SLOT_OPTIONS.map(n => (
            <button
              key={n}
              type="button"
              onClick={() => setSlotCount(n)}
              aria-pressed={slotCount === n}
              className={
                slotCount === n
                  ? 'rounded-[8px] bg-[var(--text-primary)] px-4 py-2 text-[13px] font-bold text-[var(--bg-white)]'
                  : 'rounded-[8px] border border-[var(--border-primary)] bg-[var(--bg-white)] px-4 py-2 text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
              }
            >
              Pick Any {n}
            </button>
          ))}
          {slotCount > MAX_SLOTS && <span className="text-[13px] text-[var(--text-tertiary)]">Max {MAX_SLOTS}</span>}
        </div>
      </Field>

      {/* Products */}
      <Field label="Which products can they choose from?" hint="Search by style tag, e.g. SDCP">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" />
            <input
              value={tag}
              onChange={e => setTag(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
              placeholder="SDCP"
              className={`${inputCls} pl-9`}
            />
          </div>
          <button
            type="button"
            onClick={search}
            disabled={searching || !tag.trim()}
            className="rounded-[8px] bg-[var(--text-primary)] px-4 py-2 text-[13px] font-bold text-[var(--bg-white)] disabled:opacity-50"
          >
            {searching ? <Loader2 size={15} className="animate-spin" /> : 'Find'}
          </button>
        </div>
      </Field>

      {found && found.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
              {found.length} active products · {choices.length} chosen
            </span>
            <button
              type="button"
              onClick={() => setPicked(Object.fromEntries(found.map(p => [p.handle, p.colour])))}
              className="text-[12px] font-semibold text-[var(--text-secondary)] underline-offset-2 hover:underline"
            >
              Choose all
            </button>
          </div>
          <ul className="grid max-h-[340px] gap-2 overflow-y-auto sm:grid-cols-2">
            {found.map(p => {
              const on = picked[p.handle] !== undefined
              return (
                <li key={p.handle}>
                  <label
                    className={`flex cursor-pointer items-center gap-2.5 rounded-[8px] border px-2.5 py-2 ${
                      on ? 'border-[var(--text-primary)] bg-[var(--bg-muted)]' : 'border-[var(--border-primary)] bg-[var(--bg-white)]'
                    }`}
                  >
                    <input type="checkbox" checked={on} onChange={() => toggle(p)} className="flex-none" />
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image} alt="" width={30} height={40} className="h-10 w-[30px] flex-none rounded-[3px] object-cover" />
                    ) : (
                      <span className="h-10 w-[30px] flex-none rounded-[3px] bg-[var(--bg-muted)]" />
                    )}
                    <span className="min-w-0 flex-1">
                      {on ? (
                        <input
                          value={picked[p.handle]}
                          onClick={e => e.preventDefault()}
                          onChange={e => setPicked(prev => ({ ...prev, [p.handle]: e.target.value }))}
                          aria-label={`Colour label for ${p.title}`}
                          className="w-full rounded-[4px] border border-[var(--border-primary)] bg-[var(--bg-white)] px-1.5 py-0.5 text-[12.5px] font-semibold text-[var(--text-primary)]"
                        />
                      ) : (
                        <span className="block truncate text-[12.5px] font-semibold text-[var(--text-primary)]">{p.colour}</span>
                      )}
                      <span className="mt-0.5 block truncate font-mono text-[10.5px] text-[var(--text-tertiary)]">
                        stock {p.totalInventory ?? '—'} · {p.handle}
                      </span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {/* Commercials */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Bundle price" hint="What the shopper pays">
          <input value={price} onChange={e => setPrice(e.target.value)} placeholder="2500" inputMode="decimal" className={inputCls} />
        </Field>
        <Field label="Compare at" hint="Optional strike-through">
          <input value={compareAt} onChange={e => setCompareAt(e.target.value)} placeholder="3495" inputMode="decimal" className={inputCls} />
        </Field>
        <Field label="Offer ID" hint="From the flyBundles app, e.g. FBT-565646">
          <input value={offerId} onChange={e => setOfferId(e.target.value)} placeholder="FBT-565646" className={inputCls} />
        </Field>
      </div>

      {problems.length > 0 && (
        <ul className="space-y-1">
          {problems.map(p => (
            <li key={p} className="flex items-start gap-2 text-[12.5px] text-[var(--text-tertiary)]">
              <X size={13} className="mt-0.5 flex-none" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={saving || problems.some(p => !p.startsWith('Only '))}
          className="inline-flex items-center gap-2 rounded-[8px] bg-[var(--text-primary)] px-5 py-2.5 text-[13px] font-bold text-[var(--bg-white)] disabled:opacity-40"
        >
          {saving && <Loader2 size={15} className="animate-spin" />}
          Create bundle
        </button>
        <span className="text-[12.5px] text-[var(--text-tertiary)]">
          Created as a <strong>draft</strong> — nothing goes live until you publish it.
        </span>
      </div>
    </div>
  )
}

const inputCls =
  'w-full rounded-[8px] border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[12.5px] font-semibold text-[var(--text-primary)]">{label}</span>
      {hint && <span className="mb-1.5 block text-[11.5px] text-[var(--text-tertiary)]">{hint}</span>}
      <span className="mt-1 block">{children}</span>
    </label>
  )
}
