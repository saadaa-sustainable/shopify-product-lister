'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { motion } from 'framer-motion'
import type { ColorSwatch } from '@/lib/shopify-client'
import { extractPalette, colorDistance, parseColor, rgbToHex, MATCH_THRESHOLD, type RGB } from '@/lib/image-color'
import { Tag, EmptyState, Spinner, useToast } from '@/components/ui'
import { Glyph, PageHero, StickyTabs } from '@/components/kit'
import '@/components/g2/g2.css'
import { stagger, gridContainer } from '@/lib/motion'
import { Modal } from '@/components/ui/Modal'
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

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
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
  const [focusName, setFocusName] = useState<string | null>(null)
  const overviewRef = useRef<HTMLElement>(null)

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

  // ── Overview + hero ring ───────────────────────────────────────────────────

  // Overview follows the picked swatch; defaults to the most-used colour.
  const busiest = useMemo(() => colors.reduce<ColorSwatch | null>((a, c) => (!a || c.products.length > a.products.length ? c : a), null), [colors])
  const focus = colors.find(c => c.name === focusName) ?? busiest
  const focusHex = focus ? focus.hex ?? focus.rgb : ''
  const focusImg = focus?.products.find(p => p.image) ?? null
  const focusAnalysis = focus && analyzed ? analyze(focus.rgb, swatchImg[focus.name]) : null

  function pick(c: ColorSwatch) {
    setFocusName(c.name)
    if (window.matchMedia('(max-width: 767px)').matches) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      requestAnimationFrame(() => overviewRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }))
    }
  }

  // Hero art: every colour as one ring, each segment as long as its product count.
  const ring = useMemo(() => {
    const sorted = colors.filter(c => c.products.length > 0).sort((a, b) => b.products.length - a.products.length)
    const total = sorted.reduce((n, c) => n + c.products.length, 0)
    let acc = 0
    const segs = sorted.map(c => {
      const len = c.products.length
      const seg = { name: c.name, fill: c.rgb, n: len, dash: Math.max(0.6, len - 0.6), off: -acc, mid: (acc + len / 2) / Math.max(1, total) }
      acc += len
      return seg
    })
    return { total, segs }
  }, [colors])

  const heroArt = ring.total > 0 ? (
    <svg viewBox="0 0 420 240" fill="none" className="block h-auto w-full" role="img"
      aria-label={`All ${colors.length} colours as one ring, each segment as long as its product count; ${ring.segs.slice(0, 2).map(s => s.name).join(' and ')} are the largest`}>
      <ellipse cx="210" cy="120" rx="150" ry="110" fill="var(--k-halo)" opacity=".6" />
      <g transform="translate(210 120) rotate(-90)">
        <circle r="92" stroke="var(--k-ring-track)" strokeWidth="22" />
        {ring.segs.map((s, i) => (
          <circle key={s.name} className="g2-seg" r="92" stroke={s.fill} strokeWidth="22" pathLength={ring.total}
            strokeDasharray={`${s.dash} ${ring.total - s.dash}`} strokeDashoffset={s.off} style={{ animationDelay: `${i * 18}ms` }} />
        ))}
        <circle r="80" stroke="var(--k-paper)" strokeWidth="1.5" />
      </g>
      <text x="210" y="116" textAnchor="middle" fontSize="30" fontWeight="800" fill="var(--k-ink)" style={{ fontFamily: 'var(--k-font)' }}>{colors.length}</text>
      <text x="210" y="136" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--k-ink-3)" style={{ fontFamily: 'var(--k-font)' }}>colours · {ring.total.toLocaleString('en-IN')} uses</text>
      {ring.segs.slice(0, 2).map(s => {
        // Label the two biggest segments just outside the ring, at their midpoints.
        const a = s.mid * Math.PI * 2 - Math.PI / 2
        const x0 = 210 + Math.cos(a) * 104, y0 = 120 + Math.sin(a) * 104
        const x1 = 210 + Math.cos(a) * 124, y1 = Math.min(228, Math.max(14, 120 + Math.sin(a) * 116))
        const right = Math.cos(a) >= 0
        return (
          <g key={s.name}>
            <path d={`M${x0.toFixed(1)} ${y0.toFixed(1)} L${x1.toFixed(1)} ${y1.toFixed(1)}`} stroke="var(--k-sand)" strokeWidth="1" />
            <text x={(x1 + (right ? 4 : -4)).toFixed(1)} y={(y1 + 4).toFixed(1)} textAnchor={right ? 'start' : 'end'} fontSize="10.5" fontWeight="800" fill="var(--k-ink)" style={{ fontFamily: 'var(--k-font)' }}>{s.name} {s.n}</text>
          </g>
        )
      })}
    </svg>
  ) : undefined

  const copyBtn = 'flex w-full min-h-9 items-center justify-between gap-2 rounded-lg px-2 text-left transition-colors pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <PageHero
        glyph="swatch"
        kicker="Catalog · Colours"
        title="Colour library"
        count={loading ? undefined : colors.length}
        text="Every swatch in the store. Copy a name or hex, open one to see its products, or check the swatches against the colours in the product photos."
        actions={!loading && colors.length > 0 ? (
          <button
            type="button"
            className="k-btn k-btn--y"
            onClick={runAnalysis}
            disabled={analyzing}
            title="Compare each swatch to its product image colour"
            aria-label={analyzing ? `Analyzing swatches, ${progress} of ${colors.length} done` : analyzed ? 'Re-analyze swatches vs product images' : 'Analyze swatches vs product images'}
          >
            {analyzing ? <><Spinner size={14} label="Analyzing" /><span className="tabular-nums">{progress}/{colors.length}</span></> : analyzed ? 'Re-analyze' : 'Analyze vs images'}
          </button>
        ) : undefined}
        art={heroArt}
      />

      {/* Analysis summary banner */}
      {analyzed && (
        <div className="k-row flex-wrap !gap-2 text-[13px]" role="status">
          {mismatchCount > 0 ? (
            <Tag tone="warning">{mismatchCount} mismatch{mismatchCount === 1 ? '' : 'es'}</Tag>
          ) : (
            <Tag tone="success">All match</Tag>
          )}
          <span className="text-[var(--k-ink-3)]">
            {mismatchCount > 0
              ? `${mismatchCount} swatch${mismatchCount === 1 ? '' : 'es'} differ from their product image. The image colour is available to copy below.`
              : 'All swatches roughly match their product images.'}
          </span>
        </div>
      )}

      <label className="k-search">
        <SearchIcon />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or hex…" aria-label="Search colors by name or hex value" />
      </label>

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-xl text-sm flex items-center gap-2" role="alert" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>
          {error}
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <StickyTabs items={[
          { id: 'library', label: 'Library', count: filtered.length },
          ...(focus ? [{ id: 'overview', label: `Overview · ${focus.name}` }] : []),
        ]} />
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-[10px] sm:grid-cols-[repeat(auto-fill,minmax(128px,1fr))]">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="animate-pulse rounded-2xl border border-[var(--k-line)] bg-[var(--k-paper)]" style={{ height: 136 }} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="k-panel">
          <EmptyState
            icon={<PaletteEmptyIcon />}
            title={q ? 'No colors match your search' : 'No colors found'}
            hint={q ? `Try a different name or hex value.` : undefined}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-[18px]">
          <section id="library" className="min-w-0 flex-[999_1_480px] scroll-mt-20" aria-label="Colour library">
            <motion.div
              className="grid grid-cols-2 gap-[10px] sm:grid-cols-[repeat(auto-fill,minmax(128px,1fr))]"
              variants={gridContainer(filtered.length)}
              initial="hidden"
              animate="visible"
            >
              {filtered.map(c => {
                const hex = c.hex ?? c.rgb
                const { st, imgHex } = analyzed ? analyze(c.rgb, swatchImg[c.name]) : { st: 'unknown' as const, imgHex: null }
                const on = focus?.name === c.name
                return (
                  <motion.div
                    key={c.name}
                    variants={stagger.item}
                    className="flex flex-col gap-0.5 rounded-2xl border bg-[var(--k-paper)] p-1.5 transition-[border-color,box-shadow] duration-150"
                    style={{
                      borderColor: on ? 'var(--k-y-line)' : st === 'off' ? 'var(--warning-mid)' : 'var(--k-line)',
                      boxShadow: on ? '0 0 0 3px var(--k-halo)' : undefined,
                    }}
                  >
                    {/* Swatch: picks it for the overview */}
                    <button
                      type="button"
                      onClick={() => pick(c)}
                      aria-pressed={on}
                      className="relative block h-16 w-full rounded-[11px] shadow-[inset_0_0_0_1px_rgba(22,21,19,.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      style={{ background: c.rgb }}
                      aria-label={`${c.name}: show overview, ${c.products.length} product${c.products.length === 1 ? '' : 's'}`}
                    >
                      {/* Match/mismatch badge — icon + color (never color alone) */}
                      {analyzed && st !== 'unknown' && (
                        <span
                          className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-[var(--primary-foreground)]"
                          style={{ background: st === 'match' ? 'var(--success-mid)' : 'var(--warning-mid)' }}
                          title={st === 'match' ? 'Matches product image' : 'Differs from product image'}
                          aria-label={st === 'match' ? 'Color matches product image' : 'Color differs from product image'}
                        >
                          {st === 'match' ? <MatchIcon /> : <WarnIcon />}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => copy(c.name, `${c.name}:n`, 'name')}
                      className={`${copyBtn} mt-1 text-[12.5px] font-extrabold leading-tight`}
                      style={{ background: copied === `${c.name}:n` ? 'var(--accent-soft)' : 'transparent' }}
                      aria-label={`Copy color name: ${c.name}`}
                    >
                      <span className="min-w-0">{c.name}</span>
                      <span className="shrink-0" style={{ color: copied === `${c.name}:n` ? 'var(--success-mid)' : 'var(--k-mute-2)' }}>
                        <CopyIcon done={copied === `${c.name}:n`} />
                      </span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => copy(hex, `${c.name}:h`, hex)}
                        className={`${copyBtn} min-w-0 flex-1 font-mono text-[11px] text-[var(--k-mute)]`}
                        style={{ background: copied === `${c.name}:h` ? 'var(--accent-soft)' : 'var(--k-cream-4)', fontVariantNumeric: 'tabular-nums' }}
                        aria-label={`Copy hex value: ${hex}`}
                      >
                        <span className="truncate">{hex}</span>
                        <span className="shrink-0" style={{ color: copied === `${c.name}:h` ? 'var(--success-mid)' : 'var(--k-mute-2)' }}>
                          <CopyIcon done={copied === `${c.name}:h`} />
                        </span>
                      </button>
                      <span className="shrink-0 px-1 text-[11px] font-bold tabular-nums text-[var(--k-brown)]" title={`${c.products.length} products`}>{c.products.length}</span>
                    </div>

                    {/* Suggested colour from the product image when it differs from the stored swatch */}
                    {st === 'off' && imgHex && (
                      <button
                        type="button"
                        onClick={() => copy(imgHex, `${c.name}:i`, `image ${imgHex}`)}
                        className={`${copyBtn} !justify-start font-mono text-[11px]`}
                        style={{ background: 'var(--accent-warm-tint)', color: 'var(--k-ink)', fontVariantNumeric: 'tabular-nums' }}
                        title="Colour sampled from the product image"
                        aria-label={`Copy image color: ${imgHex}`}
                      >
                        <span className="w-3.5 h-3.5 rounded shrink-0 border" style={{ background: imgHex, borderColor: 'var(--k-line)' }} aria-hidden="true" />
                        <span className="truncate">image {imgHex}</span>
                        <span className="ml-auto shrink-0" style={{ color: copied === `${c.name}:i` ? 'var(--success-mid)' : 'var(--k-mute-2)' }}>
                          <CopyIcon done={copied === `${c.name}:i`} />
                        </span>
                      </button>
                    )}
                  </motion.div>
                )
              })}
            </motion.div>
          </section>

          {focus && (
            <aside id="overview" ref={overviewRef} className="k-panel min-w-0 flex-[1_1_300px] scroll-mt-20 overflow-hidden !p-0 md:sticky md:top-[64px]" aria-label="Colour overview">
              <div className="h-[110px] border-b border-[var(--k-line)]" style={{ background: focus.rgb }} />
              <div className="flex flex-col gap-[14px] p-[18px]">
                <span className="k-cap">Colour overview</span>
                <div className="flex flex-wrap items-baseline gap-x-[10px] gap-y-1">
                  <h2 className="k-pt !text-[22px]">{focus.name}</h2>
                  <span className="text-[13px] text-[var(--k-mute)]">{focus.products.length} product{focus.products.length === 1 ? '' : 's'}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="k-btn !font-medium" style={{ fontFamily: 'var(--k-mono)', fontSize: 12.5 }}
                    onClick={() => copy(focusHex, 'm:h', focusHex)} aria-label={`Copy hex: ${focusHex}`}>
                    {focusHex} <CopyIcon done={copied === 'm:h'} />
                  </button>
                  <button type="button" className="k-btn !font-medium" style={{ fontFamily: 'var(--k-mono)', fontSize: 12.5 }}
                    onClick={() => copy(focus.rgb, 'm:r', focus.rgb)} aria-label={`Copy RGB: ${focus.rgb}`}>
                    {focus.rgb} <CopyIcon done={copied === 'm:r'} />
                  </button>
                </div>
                {focusAnalysis && focusAnalysis.st !== 'unknown' ? (
                  <div className="k-row !gap-[10px] text-[12.5px]">
                    <span className="h-6 w-6 shrink-0 rounded-md border border-[var(--k-line)]" style={{ background: focus.rgb }} aria-hidden="true" />
                    <span className="text-[var(--k-mute)]">vs</span>
                    {focusAnalysis.imgHex && (
                      <button type="button" onClick={() => copy(focusAnalysis.imgHex!, 'm:i', `image ${focusAnalysis.imgHex}`)}
                        className="inline-flex items-center gap-1.5 font-mono text-[12px]" aria-label={`Copy image color ${focusAnalysis.imgHex}`}>
                        <span className="h-6 w-6 rounded-md border border-[var(--k-line)]" style={{ background: focusAnalysis.imgHex }} aria-hidden="true" />
                        {focusAnalysis.imgHex} <CopyIcon done={copied === 'm:i'} />
                      </button>
                    )}
                    <span className="ml-auto inline-flex items-center gap-1 font-bold" style={{ color: focusAnalysis.st === 'match' ? 'var(--success-mid)' : 'var(--warning-mid)' }}>
                      {focusAnalysis.st === 'match' ? <MatchIcon /> : <WarnIcon />}
                      {focusAnalysis.st === 'match' ? 'Matches photo' : 'Differs from photo'}
                    </span>
                  </div>
                ) : (
                  <div className="k-row !gap-[10px] text-[12.5px] text-[var(--k-ink-3)]">
                    <Glyph kind="image" size={24} />
                    Run &quot;Analyze vs images&quot; to compare this swatch with each product photo.
                  </div>
                )}
                {focusImg && (
                  <a href={`https://admin.shopify.com/store/${ADMIN_STORE}/products/${numericId(focusImg.id)}`} target="_blank" rel="noreferrer"
                    className="flex items-center gap-3 rounded-[14px] border border-[var(--k-line-2)] p-2 text-[var(--k-ink)] hover:border-[var(--k-line-hover)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={cdnImg(focusImg.image, 50)} alt="" width={50} height={66} loading="lazy" decoding="async" className="h-[66px] w-[50px] shrink-0 rounded-[9px] bg-[#F6F1E7] object-contain" />
                    <span className="flex-1 text-[13px] font-bold leading-snug">{focusImg.title}</span>
                  </a>
                )}
                <button type="button" onClick={() => setActive(focus)} className="self-start text-[13px] font-extrabold text-[var(--k-brown)] hover:underline">
                  Open all {focus.products.length} product{focus.products.length === 1 ? '' : 's'} →
                </button>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Products dialog */}
      <Modal open={Boolean(active)} onClose={() => setActive(null)} title={active ? `${active.name} color details` : 'Color details'} width={672}>
        {active && (
          <div className="max-h-[72vh] flex flex-col">
              {/* Modal header */}
              <div className="flex items-center gap-3 pb-4 border-b" style={{ borderColor: 'var(--border)' }}>
                <span
                  className="w-12 h-12 rounded-xl border shrink-0"
                  style={{ background: active.rgb, borderColor: 'var(--border)' }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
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
              </div>

              {/* Modal body — product grid */}
              <div className="pt-4 overflow-y-auto">
                <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: 'var(--text2)' }}>
                  Used in {active.products.length} product{active.products.length === 1 ? '' : 's'}. Swatch compared with image colour.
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
                          borderColor: st === 'off' ? 'var(--warning-mid)' : 'var(--border)',
                        }}
                      >
                        <a
                          href={`https://admin.shopify.com/store/${ADMIN_STORE}/products/${numericId(p.id)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="group block"
                          aria-label={`Open ${p.title} in Shopify admin`}
                        >
                          <div className="aspect-[3/4]" style={{ background: '#F6F1E7' }}>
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
                              <div className="w-full h-full flex items-center justify-center text-xs" style={{ color: 'var(--text3)' }}>
                                no image
                              </div>
                            )}
                          </div>
                          <p className="text-xs leading-tight px-2 pt-2 line-clamp-2" style={{ color: 'var(--text2)' }}>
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
                          <span className="text-xs" style={{ color: 'var(--text3)' }}>vs</span>
                          {imgHex ? (
                            <button
                              type="button"
                              onClick={() => copy(imgHex, `ov:${p.id}`, `image ${imgHex}`)}
                              className="inline-flex items-center gap-1 text-xs font-mono px-1.5 py-0.5 rounded"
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
                            <span className="inline-flex items-center gap-1 text-xs" style={{ color: 'var(--text3)' }}>
                              <Spinner size={10} label="Analysing image colour" />
                              analysing…
                            </span>
                          )}
                          {/* Status: icon + text (never color alone) */}
                          {st !== 'unknown' && (
                            <span
                              className="ml-auto text-xs font-semibold inline-flex items-center gap-0.5"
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
          </div>
        )}
      </Modal>
    </div>
  )
}
