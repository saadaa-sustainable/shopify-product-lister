'use client'

import { useState, useEffect, useMemo } from 'react'
import type { ColorSwatch } from '@/lib/shopify-client'
import { extractPalette, colorDistance, parseColor, rgbToHex, MATCH_THRESHOLD, type RGB } from '@/lib/image-color'

const ADMIN_STORE = 'saadaa-design'
const numericId = (gid: string) => gid.split('/').pop() ?? gid

function CopyIcon({ done }: { done: boolean }) {
  return done ? (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
  )
}

export default function ColorRepository() {
  const [colors, setColors] = useState<ColorSwatch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [active, setActive] = useState<ColorSwatch | null>(null)

  // Image-analysis state (palette = top colour clusters per image)
  const [swatchImg, setSwatchImg] = useState<Record<string, RGB[]>>({}) // color name -> palette of first product image
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzed, setAnalyzed] = useState(false)
  const [progress, setProgress] = useState(0)
  const [ovImg, setOvImg] = useState<Record<string, RGB[]>>({}) // productId -> palette (active overlay)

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
      setToast(`Copied ${label}`)
      setTimeout(() => setCopied(c => (c === key ? null : c)), 1200)
      setTimeout(() => setToast(t => (t === `Copied ${label}` ? null : t)), 1600)
    } catch {
      setToast('Copy failed')
      setTimeout(() => setToast(null), 1600)
    }
  }

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return colors
    return colors.filter(c => c.name.toLowerCase().includes(s) || (c.hex ?? '').toLowerCase().includes(s) || c.rgb.toLowerCase().includes(s))
  }, [colors, q])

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

  const mismatchCount = analyzed ? filtered.filter(c => analyze(c.rgb, swatchImg[c.name]).st === 'off').length : 0

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>Color repository</h1>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--text3)' }}>
            {loading ? 'Loading swatches…' : `${colors.length} colors · tap name/hex to copy, tap a swatch for products`}
          </p>
        </div>
        {!loading && colors.length > 0 && (
          <button
            onClick={runAnalysis}
            disabled={analyzing}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-colors disabled:opacity-60"
            style={{ borderColor: 'var(--border-mid)', color: 'var(--text2)' }}
            title="Compare each swatch to its product image colour"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a9 9 0 1 0 9 9" /><path d="M12 7v5l3 2" /></svg>
            {analyzing ? `Analyzing ${progress}/${colors.length}…` : analyzed ? 'Re-analyze' : 'Analyze vs images'}
          </button>
        )}
      </div>

      {analyzed && (
        <div className="px-3 py-2 rounded-xl text-xs sm:text-sm" style={{ background: mismatchCount ? 'var(--accent-warm-tint)' : 'var(--bg-muted)', color: 'var(--text2)' }}>
          {mismatchCount > 0
            ? `⚠ ${mismatchCount} swatch${mismatchCount === 1 ? '' : 'es'} differ from their product image — flagged below with the image colour to copy.`
            : 'All swatches roughly match their product images.'}
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <svg className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text3)' }}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search by name or hex…"
          className="w-full pl-9 pr-3 py-2.5 rounded-xl border text-base focus:outline-none focus:ring-2"
          style={{ background: 'var(--bg-white)', borderColor: 'var(--border)', color: 'var(--text)', ['--tw-ring-color' as string]: 'var(--accent-soft)' }}
        />
      </div>

      {error && <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>{error}</div>}

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="rounded-2xl border animate-pulse" style={{ background: 'var(--surface)', borderColor: 'var(--border)', height: 130 }} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border py-16 text-center text-sm" style={{ background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text3)' }}>No colors found.</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3">
          {filtered.map(c => {
            const hex = c.hex ?? c.rgb
            const { st, imgHex } = analyzed ? analyze(c.rgb, swatchImg[c.name]) : { st: 'unknown' as const, imgHex: null }
            return (
              <div key={c.name} className="rounded-xl sm:rounded-2xl border overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5" style={{ background: 'var(--surface)', borderColor: st === 'off' ? 'var(--accent-sand)' : 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                <button
                  type="button"
                  onClick={() => setActive(c)}
                  className="relative w-full h-16 sm:h-28 group"
                  style={{ background: c.rgb }}
                  aria-label={`${c.name} — view ${c.products.length} products`}
                >
                  {analyzed && st !== 'unknown' && (
                    <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-white" style={{ background: st === 'match' ? '#16a34a' : '#d97706' }} title={st === 'match' ? 'Matches image' : 'Differs from image'}>
                      {st === 'match'
                        ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                        : <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4M12 17h.01" /></svg>}
                    </span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-white" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.45), transparent)' }}>
                    {c.products.length} product{c.products.length === 1 ? '' : 's'}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="opacity-90"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                  </span>
                </button>

                <div className="p-2 space-y-1">
                  <button type="button" onClick={() => copy(c.name, `${c.name}:n`, 'name')} className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors active:scale-[0.98]" style={{ color: 'var(--text)', background: copied === `${c.name}:n` ? 'var(--accent-soft)' : 'transparent' }}>
                    <span className="truncate text-left">{c.name}</span>
                    <span className="shrink-0" style={{ color: copied === `${c.name}:n` ? '#16a34a' : 'var(--text3)' }}><CopyIcon done={copied === `${c.name}:n`} /></span>
                  </button>
                  <button type="button" onClick={() => copy(hex, `${c.name}:h`, hex)} className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-lg text-[11px] sm:text-xs font-mono transition-colors active:scale-[0.98]" style={{ color: 'var(--text2)', background: copied === `${c.name}:h` ? 'var(--accent-soft)' : 'var(--bg-muted)' }}>
                    <span className="truncate text-left">{hex}</span>
                    <span className="shrink-0" style={{ color: copied === `${c.name}:h` ? '#16a34a' : 'var(--text3)' }}><CopyIcon done={copied === `${c.name}:h`} /></span>
                  </button>
                  {/* Suggested colour from the product image when it differs from the stored swatch */}
                  {st === 'off' && imgHex && (
                    <button type="button" onClick={() => copy(imgHex, `${c.name}:i`, `image ${imgHex}`)} className="w-full flex items-center gap-2 px-2 py-2 rounded-lg text-[11px] sm:text-xs font-mono transition-colors active:scale-[0.98]" style={{ background: 'var(--accent-warm-tint)', color: 'var(--text)' }} title="Colour sampled from the product image">
                      <span className="w-3.5 h-3.5 rounded shrink-0 border" style={{ background: imgHex, borderColor: 'var(--border)' }} />
                      <span className="truncate text-left">image {imgHex}</span>
                      <span className="ml-auto shrink-0" style={{ color: copied === `${c.name}:i` ? '#16a34a' : 'var(--text3)' }}><CopyIcon done={copied === `${c.name}:i`} /></span>
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg" style={{ background: 'var(--text)', color: 'var(--bg-base)' }} role="status" aria-live="polite">{toast}</div>
      )}

      {/* Products overlay */}
      {active && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setActive(null)}>
          <div className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border max-h-[88vh] flex flex-col" style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-xl)' }} onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 p-4 border-b" style={{ borderColor: 'var(--border)' }}>
              <span className="w-12 h-12 rounded-xl border shrink-0" style={{ background: active.rgb, borderColor: 'var(--border)' }} />
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-base truncate" style={{ color: 'var(--text)' }}>{active.name}</h3>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  <button type="button" onClick={() => copy(active.hex ?? active.rgb, 'm:h', active.hex ?? active.rgb)} className="text-xs font-mono inline-flex items-center gap-1 px-2 py-1 rounded-lg" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>{active.hex ?? active.rgb} <CopyIcon done={copied === 'm:h'} /></button>
                  <button type="button" onClick={() => copy(active.rgb, 'm:r', active.rgb)} className="text-xs font-mono inline-flex items-center gap-1 px-2 py-1 rounded-lg" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>{active.rgb} <CopyIcon done={copied === 'm:r'} /></button>
                </div>
              </div>
              <button onClick={() => setActive(null)} aria-label="Close" className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-4 overflow-y-auto">
              <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: 'var(--text2)' }}>Used in {active.products.length} product{active.products.length === 1 ? '' : 's'} · swatch vs image colour</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {active.products.map(p => {
                  const { st, imgHex } = analyze(active.rgb, ovImg[p.id])
                  return (
                    <div key={p.id} className="rounded-xl border overflow-hidden" style={{ background: 'var(--bg-white)', borderColor: st === 'off' ? 'var(--accent-sand)' : 'var(--border)' }}>
                      <a href={`https://admin.shopify.com/store/${ADMIN_STORE}/products/${numericId(p.id)}`} target="_blank" rel="noreferrer" className="group block">
                        <div className="aspect-[3/4]" style={{ background: 'var(--bg-muted)' }}>
                          {p.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.image} alt={p.title} className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.03]" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[10px]" style={{ color: 'var(--text3)' }}>no image</div>
                          )}
                        </div>
                        <p className="text-[11px] leading-tight px-2 pt-2 line-clamp-2" style={{ color: 'var(--text2)' }}>{p.title}</p>
                      </a>
                      {/* swatch vs image dots */}
                      <div className="flex items-center gap-1.5 px-2 pb-2 pt-1.5">
                        <span className="w-4 h-4 rounded border shrink-0" style={{ background: active.rgb, borderColor: 'var(--border)' }} title="Stored swatch" />
                        <span className="text-[10px]" style={{ color: 'var(--text3)' }}>vs</span>
                        {imgHex ? (
                          <button type="button" onClick={() => copy(imgHex, `ov:${p.id}`, `image ${imgHex}`)} className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-muted)', color: 'var(--text2)' }} title="Image colour (tap to copy)">
                            <span className="w-3.5 h-3.5 rounded border" style={{ background: imgHex, borderColor: 'var(--border)' }} />{imgHex}
                          </button>
                        ) : (
                          <span className="text-[10px]" style={{ color: 'var(--text3)' }}>analysing…</span>
                        )}
                        {st !== 'unknown' && (
                          <span className="ml-auto text-[10px] font-semibold" style={{ color: st === 'match' ? '#16a34a' : '#d97706' }}>{st === 'match' ? '✓ ok' : '⚠ off'}</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
