'use client'

import { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { ColorSwatch } from '@/lib/shopify-client'
import { extractPalette, colorDistance, parseColor, rgbToHex, MATCH_THRESHOLD, type RGB } from '@/lib/image-color'
import { Button, Input, Tag, EmptyState, Spinner, useToast } from '@/components/ui'
import { stagger, gridContainer, modalVariants, backdrop } from '@/lib/motion'
import { cdnImg } from '@/lib/cdn'
import { useDebounced } from '@/lib/useDebounced'

const ADMIN_STORE = 'saadaa-design'
const numericId = (gid: string) => gid.split('/').pop() ?? gid

// ── Icons ─────────────────────────────────────────────────────────────────────

function CopyIcon({ done }: { done: boolean }) {
  return done ? (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
  )
}

function ScanIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a9 9 0 1 0 9 9" /><path d="M12 7v5l3 2" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function ArrowRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M12 5l7 7-7 7" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

function MatchIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

function WarnIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 9v4M12 17h.01" />
    </svg>
  )
}

function PaletteEmptyIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: 'var(--text3)', margin: '0 auto' }}>
      <circle cx="12" cy="12" r="10" />
      <circle cx="8.5" cy="10" r="1.5" />
      <circle cx="15.5" cy="10" r="1.5" />
      <path d="M7 14s1.25 2 5 2 5-2 5-2" />
    </svg>
  )
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function ColorRepository() {
  const [colors, setColors] = useState<ColorSwatch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [active, setActive] = useState<ColorSwatch | null>(null)

  // Image-analysis state (palette = top colour clusters per image)
  const [swatchImg, setSwatchImg] = useState<Record<string, RGB[]>>({}) // color name -> palette of first product image
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzed, setAnalyzed] = useState(false)
  const [progress, setProgress] = useState(0)
  const [ovImg, setOvImg] = useState<Record<string, RGB[]>>({}) // productId -> palette (active overlay)

  const toast = useToast()

  useEffect(() => {
    let on = true
    ;(async () => {
      try {
        const res = await fetch('/api/shopify/colors')
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Load failed')
        if (on) setColors(data.colors ?? [])
      } catch (e) {
        if (on) setError(e instanceof Error ? e.message : 'Load failed')
      } finally {
        if (on) setLoading(false)
      }
    })()
    return () => { on = false }
  }, [])

  useEffect(() => {
    if (!active) return
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setActive(null) }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [active])

  // Analyse each product image of the opened swatch.
  useEffect(() => {
    if (!active) { setOvImg({}); return }
    let on = true
    ;(async () => {
      const entries = await Promise.all(
        active.products.map(async p => [p.id, p.image ? await extractPalette(p.image) : []] as const),
      )
      if (on) setOvImg(Object.fromEntries(entries))
    })()
    return () => { on = false }
  }, [active])

  async function runAnalysis() {
    setAnalyzing(true)
    setProgress(0)
    const items = colors.map(c => ({ name: c.name, url: c.products.find(p => p.image)?.image ?? null }))
    const result: Record<string, RGB[]> = {}
    let idx = 0
    let done = 0
    const LIMIT = 10
    async function worker() {
      while (idx < items.length) {
        const it = items[idx++]
        result[it.name] = it.url ? await extractPalette(it.url) : []
        done++
        setProgress(done)
      }
    }
    await Promise.all(Array.from({ length: Math.min(LIMIT, items.length) }, worker))
    setSwatchImg(result)
    setAnalyzed(true)
    setAnalyzing(false)
  }

  async function copy(text: string, key: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      toast.show(`Copied ${label}`, { tone: 'success', duration: 2000 })
      setTimeout(() => setCopied(c => (c === key ? null : c)), 1200)
    } catch {
      toast.show('Copy failed', { tone: 'error' })
    }
  }

  const dq = useDebounced(q, 300)
  const filtered = useMemo(() => {
    const s = dq.trim().toLowerCase()
    if (!s) return colors
    return colors.filter(c => c.name.toLowerCase().includes(s) || (c.hex ?? '').toLowerCase().includes(s) || c.rgb.toLowerCase().includes(s))
  }, [colors, dq])

  // Compare a stored swatch against an image's colour palette.
  // Match if the swatch is close to ANY prominent cluster (robust to multi-garment shots).
  function analyze(stored: string, palette: RGB[] | undefined): { st: 'match' | 'off' | 'unknown'; imgHex: string | null } {
    const s = parseColor(stored)
    if (!s || !palette || !palette.length) return { st: 'unknown', imgHex: null }
    let nearest = palette[0]
    let nd = Infinity
    for (const c of palette) { const d = colorDistance(s, c); if (d < nd) { nd = d; nearest = c } }
    const st = nd <= MATCH_THRESHOLD ? 'match' : 'off'
    // When matched, show the matched garment colour (≈ swatch); when off, the image's dominant colour.
    return { st, imgHex: rgbToHex(st === 'match' ? nearest : palette[0]) }
  }

  const mismatchCount = useMemo(
    () => (analyzed ? filtered.filter(c => analyze(c.rgb, swatchImg[c.name]).st === 'off').length : 0),
    [analyzed, filtered, swatchImg], // eslint-disable-line react-hooks/exhaustive-deps
  )

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 lg:items-start">
      {/* Controls tile — header + analysis + search (left rail on desktop) */}
      <div className="solid-card p-4 sm:p-5 space-y-4 lg:col-span-1 lg:sticky lg:top-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
            Color repository
          </h1>
          <p className="text-xs sm:text-sm mt-0.5 tabular-nums" style={{ color: 'var(--text3)' }}>
            {loading
              ? 'Loading swatches…'
              : `${colors.length} colors · tap name/hex to copy, tap a swatch for products`}
          </p>
        </div>

        {!loading && colors.length > 0 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={runAnalysis}
            disabled={analyzing}
            loading={analyzing}
            icon={!analyzing ? <ScanIcon /> : undefined}
            title="Compare each swatch to its product image colour"
            aria-label={analyzing ? `Analyzing swatches, ${progress} of ${colors.length} done` : analyzed ? 'Re-analyze swatches vs product images' : 'Analyze swatches vs product images'}
            className="shrink-0"
          >
            {analyzing
              ? <span style={{ fontVariantNumeric: 'tabular-nums' }}>{progress}/{colors.length}</span>
              : analyzed ? 'Re-analyze' : 'Analyze vs images'}
          </Button>
        )}
      </div>

      {/* Analysis summary banner */}
      {analyzed && (
        <div
          className="px-3 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-2"
          style={{
            background: mismatchCount ? 'var(--accent-warm-tint)' : 'var(--bg-muted)',
            color: 'var(--text2)',
          }}
        >
          {mismatchCount > 0 ? (
            <Tag tone="warning">
              {mismatchCount} mismatch{mismatchCount === 1 ? '' : 'es'}
            </Tag>
          ) : (
            <Tag tone="success">All match</Tag>
          )}
          <span>
            {mismatchCount > 0
              ? `${mismatchCount} swatch${mismatchCount === 1 ? '' : 'es'} differ from their product image — flagged below with the image colour to copy.`
              : 'All swatches roughly match their product images.'}
          </span>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text3)' }}>
          <SearchIcon />
        </span>
        <Input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search by name or hex…"
          className="pl-9"
          aria-label="Search colors by name or hex value"
        />
      </div>
      </div>

      {/* Swatch grid tile — main area (spans 2 cols on desktop) */}
      <div className="solid-card p-4 sm:p-5 space-y-4 lg:col-span-2">
      {/* Error */}
      {error && (
        <div
          className="px-4 py-3 rounded-xl text-sm flex items-center gap-2"
          role="alert"
          style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>
          {error}
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl border animate-pulse"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', height: 130 }}
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<PaletteEmptyIcon />}
          title={q ? 'No colors match your search' : 'No colors found'}
          hint={q ? `Try a different name or hex value.` : undefined}
        />
      ) : (
        <motion.div
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3"
          variants={gridContainer(filtered.length)}
          initial="hidden"
          animate="visible"
        >
          {filtered.map(c => {
            const hex = c.hex ?? c.rgb
            const { st, imgHex } = analyzed ? analyze(c.rgb, swatchImg[c.name]) : { st: 'unknown' as const, imgHex: null }
            return (
              <motion.div
                key={c.name}
                variants={stagger.item}
                className="group rounded-xl sm:rounded-2xl border overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-1 active:scale-[0.99]"
                style={{
                  background: 'var(--surface)',
                  borderColor: st === 'off' ? 'var(--accent-sand)' : 'var(--border)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                {/* Swatch click area */}
                <button
                  type="button"
                  onClick={() => setActive(c)}
                  className="relative w-full h-16 sm:h-28 transition-transform duration-200 active:scale-[0.98]"
                  style={{ background: c.rgb }}
                  aria-label={`${c.name} — view ${c.products.length} product${c.products.length === 1 ? '' : 's'}`}
                >
                  {/* Match/mismatch badge — icon + color (never color alone) */}
                  {analyzed && st !== 'unknown' && (
                    <span
                      className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-white"
                      style={{ background: st === 'match' ? 'var(--success-mid)' : 'var(--warning-mid)' }}
                      title={st === 'match' ? 'Matches product image' : 'Differs from product image'}
                      aria-label={st === 'match' ? 'Color matches product image' : 'Color differs from product image'}
                    >
                      {st === 'match' ? <MatchIcon /> : <WarnIcon />}
                    </span>
                  )}

                  {/* Product count overlay */}
                  <span
                    className="absolute inset-x-0 bottom-0 flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-white"
                    style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.45), transparent)' }}
                  >
                    {c.products.length} product{c.products.length === 1 ? '' : 's'}
                    <ArrowRightIcon />
                  </span>
                </button>

                {/* Name + hex copy buttons */}
                <div className="p-2 space-y-1">
                  <button
                    type="button"
                    onClick={() => copy(c.name, `${c.name}:n`, 'name')}
                    className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors active:scale-[0.98]"
                    style={{
                      color: 'var(--text)',
                      background: copied === `${c.name}:n` ? 'var(--accent-soft)' : 'transparent',
                    }}
                    aria-label={`Copy color name: ${c.name}`}
                  >
                    <span className="truncate text-left">{c.name}</span>
                    <span className="shrink-0" style={{ color: copied === `${c.name}:n` ? 'var(--success-mid)' : 'var(--text3)' }}>
                      <CopyIcon done={copied === `${c.name}:n`} />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => copy(hex, `${c.name}:h`, hex)}
                    className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-lg text-[11px] sm:text-xs font-mono transition-colors active:scale-[0.98]"
                    style={{
                      color: 'var(--text2)',
                      background: copied === `${c.name}:h` ? 'var(--accent-soft)' : 'var(--bg-muted)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                    aria-label={`Copy hex value: ${hex}`}
                  >
                    <span className="truncate text-left">{hex}</span>
                    <span className="shrink-0" style={{ color: copied === `${c.name}:h` ? 'var(--success-mid)' : 'var(--text3)' }}>
                      <CopyIcon done={copied === `${c.name}:h`} />
                    </span>
                  </button>

                  {/* Suggested colour from the product image when it differs from the stored swatch */}
                  {st === 'off' && imgHex && (
                    <button
                      type="button"
                      onClick={() => copy(imgHex, `${c.name}:i`, `image ${imgHex}`)}
                      className="w-full flex items-center gap-2 px-2 py-2 rounded-lg text-[11px] sm:text-xs font-mono transition-colors active:scale-[0.98]"
                      style={{
                        background: 'var(--accent-warm-tint)',
                        color: 'var(--text)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                      title="Colour sampled from the product image"
                      aria-label={`Copy image color: ${imgHex}`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded shrink-0 border"
                        style={{ background: imgHex, borderColor: 'var(--border)' }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-left">image {imgHex}</span>
                      <span className="ml-auto shrink-0" style={{ color: copied === `${c.name}:i` ? 'var(--success-mid)' : 'var(--text3)' }}>
                        <CopyIcon done={copied === `${c.name}:i`} />
                      </span>
                    </button>
                  )}
                </div>
              </motion.div>
            )
          })}
        </motion.div>
      )}
      </div>

      {/* Products overlay */}
      <AnimatePresence>
        {active && (
          <motion.div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            variants={backdrop}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{ background: 'rgba(0,0,0,0.5)' }}
            onClick={() => setActive(null)}
            aria-label="Color detail overlay"
          >
            <motion.div
              className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border max-h-[88vh] flex flex-col"
              variants={modalVariants}
              style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-xl)' }}
              onClick={e => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="color-detail-heading"
            >
              {/* Modal header */}
              <div className="flex items-center gap-3 p-4 border-b" style={{ borderColor: 'var(--border)' }}>
                <span
                  className="w-12 h-12 rounded-xl border shrink-0"
                  style={{ background: active.rgb, borderColor: 'var(--border)' }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <h2 id="color-detail-heading" className="font-bold text-base truncate" style={{ color: 'var(--text)' }}>{active.name}</h2>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    <button
                      type="button"
                      onClick={() => copy(active.hex ?? active.rgb, 'm:h', active.hex ?? active.rgb)}
                      className="text-xs font-mono inline-flex items-center gap-1 px-2 py-1 rounded-lg"
                      style={{
                        background: 'var(--bg-muted)',
                        color: 'var(--text2)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                      aria-label={`Copy hex: ${active.hex ?? active.rgb}`}
                    >
                      {active.hex ?? active.rgb} <CopyIcon done={copied === 'm:h'} />
                    </button>
                    <button
                      type="button"
                      onClick={() => copy(active.rgb, 'm:r', active.rgb)}
                      className="text-xs font-mono inline-flex items-center gap-1 px-2 py-1 rounded-lg"
                      style={{
                        background: 'var(--bg-muted)',
                        color: 'var(--text2)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                      aria-label={`Copy RGB: ${active.rgb}`}
                    >
                      {active.rgb} <CopyIcon done={copied === 'm:r'} />
                    </button>
                  </div>
                </div>
                <button
                  onClick={() => setActive(null)}
                  aria-label="Close color detail"
                  className="w-11 h-11 rounded-full flex items-center justify-center shrink-0"
                  style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}
                >
                  <CloseIcon />
                </button>
              </div>

              {/* Modal body — product grid */}
              <div className="p-4 overflow-y-auto">
                <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: 'var(--text2)' }}>
                  Used in {active.products.length} product{active.products.length === 1 ? '' : 's'} · swatch vs image colour
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {active.products.map(p => {
                    const { st, imgHex } = analyze(active.rgb, ovImg[p.id])
                    return (
                      <div
                        key={p.id}
                        className="rounded-xl border overflow-hidden"
                        style={{
                          background: 'var(--bg-white)',
                          borderColor: st === 'off' ? 'var(--accent-sand)' : 'var(--border)',
                        }}
                      >
                        <a
                          href={`https://admin.shopify.com/store/${ADMIN_STORE}/products/${numericId(p.id)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="group block"
                          aria-label={`Open ${p.title} in Shopify admin`}
                        >
                          <div className="aspect-[3/4]" style={{ background: 'var(--bg-muted)' }}>
                            {p.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={cdnImg(p.image, 200)}
                                alt={p.title}
                                width={200}
                                height={267}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.03]"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px]" style={{ color: 'var(--text3)' }}>
                                no image
                              </div>
                            )}
                          </div>
                          <p className="text-[11px] leading-tight px-2 pt-2 line-clamp-2" style={{ color: 'var(--text2)' }}>
                            {p.title}
                          </p>
                        </a>

                        {/* Swatch vs image colour comparison */}
                        <div className="flex items-center gap-1.5 px-2 pb-2 pt-1.5">
                          <span
                            className="w-4 h-4 rounded border shrink-0"
                            style={{ background: active.rgb, borderColor: 'var(--border)' }}
                            title="Stored swatch"
                            aria-label="Stored swatch color"
                          />
                          <span className="text-[10px]" style={{ color: 'var(--text3)' }}>vs</span>
                          {imgHex ? (
                            <button
                              type="button"
                              onClick={() => copy(imgHex, `ov:${p.id}`, `image ${imgHex}`)}
                              className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded"
                              style={{
                                background: 'var(--bg-muted)',
                                color: 'var(--text2)',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                              title="Image colour (tap to copy)"
                              aria-label={`Copy image color ${imgHex}`}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded border"
                                style={{ background: imgHex, borderColor: 'var(--border)' }}
                                aria-hidden="true"
                              />
                              {imgHex}
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: 'var(--text3)' }}>
                              <Spinner size={10} label="Analysing image colour" />
                              analysing…
                            </span>
                          )}
                          {/* Status: icon + text (never color alone) */}
                          {st !== 'unknown' && (
                            <span
                              className="ml-auto text-[10px] font-semibold inline-flex items-center gap-0.5"
                              style={{ color: st === 'match' ? 'var(--success-mid)' : 'var(--warning-mid)' }}
                              aria-label={st === 'match' ? 'Color matches' : 'Color mismatch'}
                            >
                              {st === 'match' ? <MatchIcon /> : <WarnIcon />}
                              {st === 'match' ? 'ok' : 'off'}
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
