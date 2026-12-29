'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react'
import { PageHero, Panel, Status, type StatusTone } from '@/components/kit'
import { SearchSuggest } from '@/components/search/SearchSuggest'
import Skeleton from '@/components/ui/Skeleton'
import { buildLink, STORE_URL, type AdCategory, type AdColour, type AdLink, type Gender } from '@/lib/ad-links'
import { rankSuggestions, type Suggestion } from '@/lib/search/fuzzy'

type Picked = { gender: Gender; cat?: string; style?: string; item?: string }
type LinkCheck = { path: string; state: 'ready' | 'missing' | 'different' | 'unknown'; stats: { visits: number; addedToBag: number } | null }
interface Found extends Suggestion { pick: Picked }

const num = new Intl.NumberFormat('en-IN')
const GENDERS: { id: Gender; label: string }[] = [{ id: 'women', label: 'Women' }, { id: 'men', label: 'Men' }]
const label = (g: Gender) => (g === 'women' ? 'Women' : 'Men')
const colours = (n: number) => `${num.format(n)} ${n === 1 ? 'colour' : 'colours'}`
const query = (p: Picked) => new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1])).toString()

const STATE: Record<LinkCheck['state'], { tone: StatusTone; text: string }> = {
  ready: { tone: 'ok', text: 'Short link works' },
  missing: { tone: 'warn', text: 'Not live yet. Copy link gives the long address, which works today.' },
  different: { tone: 'warn', text: 'Still opens the older page. Copy link gives the long address, which works today.' },
  unknown: { tone: 'muted', text: 'Could not check it. Copy link gives the long address, which works.' },
}

/** Everything someone may type: colours, styles, categories, and the styles the page has no row for. */
function searchPool(categories: readonly AdCategory[]): Found[] {
  return categories.flatMap(c => {
    const at = { gender: c.gender, cat: c.slug }
    return [
      { label: `${label(c.gender)} ${c.name}`, kind: 'Category', pick: at },
      ...c.rows.flatMap((r): Found[] => [
        { label: `${label(c.gender)} ${r.title} · ${r.code}`, kind: 'Style', pick: { ...at, style: r.slug } },
        ...r.colours.map((x): Found => ({ label: `${label(c.gender)} ${x.colour} ${r.title} · ${r.code}`, kind: x.stock > 0 ? 'Colour' : 'Sold out', pick: { ...at, style: r.slug, item: x.stock > 0 ? x.slug : undefined } })),
      ]),
      ...c.missing.map((m): Found => ({ label: `${label(c.gender)} ${m.title} · ${m.code}`, kind: 'Not on the page', pick: at })),
    ]
  })
}

const sizeText = (c: AdColour) => (!c.stock ? 'Sold out: the page hides it' : c.sizes.length <= 2 ? `Only ${c.sizes.join(', ')} left` : `${c.sizes[0]} – ${c.sizes[c.sizes.length - 1]} · ${num.format(c.stock)} in stock`)

/** One sliding line that runs to the card's edges on a phone and wraps on wider screens. The picked item is kept in view. */
function Slider({ label, picked, wrap, children }: { label: string; picked?: string; wrap?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = ref.current, on = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (box) box.scrollLeft = on ? on.offsetLeft - box.offsetLeft - (box.clientWidth - on.offsetWidth) / 2 : 0
  }, [picked])
  return <div ref={ref} role="group" aria-label={label} className={`-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0 ${wrap ? 'sm:flex-wrap sm:overflow-visible' : ''}`}>{children}</div>
}

export default function AdLinksPage() {
  const [categories, setCategories] = useState<AdCategory[] | null>(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [pick, setPick] = useState<Picked>({ gender: 'women' })
  const [q, setQ] = useState('')
  const [check, setCheck] = useState<LinkCheck | null>(null)
  const [copied, setCopied] = useState('')
  const [making, setMaking] = useState(false)
  const [note, setNote] = useState<{ path: string; text: string } | null>(null)
  const result = useRef<HTMLDivElement>(null)

  const load = useCallback(async (fresh = false) => {
    setRefreshing(true)
    try {
      const r = await fetch(`/api/ad-links${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' })
      const j = await r.json() as { categories?: AdCategory[]; error?: string }
      if (!r.ok || !j.categories) throw new Error(j.error)
      setCategories(j.categories); setError('')
    } catch (e) { setError((e instanceof Error && e.message) || 'Could not read the page from Shopify.') }
    setRefreshing(false)
  }, [])
  useEffect(() => {
    // The pick is kept in the address, so a refresh or a shared address opens the same product.
    const p = Object.fromEntries(new URLSearchParams(window.location.search)) as Partial<Picked>
    if (p.gender === 'men' || p.gender === 'women') setPick({ gender: p.gender, cat: p.cat, style: p.style, item: p.item })
    load()
  }, [load])

  const category = categories?.find(c => c.gender === pick.gender && c.slug === pick.cat)
  const row = category?.rows.find(r => r.slug === pick.style)
  const colour = row?.colours.find(c => c.slug === pick.item)
  const link = useMemo<AdLink>(() => buildLink(pick.gender, category, row, colour), [pick.gender, category, row, colour])
  const pool = useMemo(() => searchPool(categories ?? []), [categories])
  const nothing = q.trim().length > 1 && !!categories && !rankSuggestions(pool, q, 1).length

  const choose = (next: Picked, show = false) => {
    setPick(next); setQ('')
    window.history.replaceState(null, '', `?${query(next)}`)
    if (show) result.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  useEffect(() => {
    if (!categories) return
    const stop = new AbortController()
    const t = window.setTimeout(async () => {
      const unknown: LinkCheck = { path: link.path, state: 'unknown', stats: null }
      try {
        const r = await fetch(`/api/ad-links?${link.target.split('?')[1]}`, { cache: 'no-store', signal: stop.signal })
        setCheck(r.ok ? { path: link.path, ...await r.json() } : unknown)
      } catch { if (!stop.signal.aborted) setCheck(unknown) }
    }, 250)
    return () => { window.clearTimeout(t); stop.abort() }
  }, [link, categories])

  const now = check?.path === link.path ? check : null
  // The address for the ad is always the short one. Until Shopify has it, Copy and Open use the full address, which works today.
  const short = STORE_URL + link.path
  const full = STORE_URL + link.target
  const works = now?.state === 'ready'
  const url = works ? short : full
  const message = note?.path === link.path ? note.text : ''

  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(url); window.setTimeout(() => setCopied(''), 2000) }
    catch { setNote({ path: link.path, text: 'Copy did not work here. Select the link and copy it.' }) }
  }
  async function make() {
    setMaking(true)
    try {
      const r = await fetch('/api/ad-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new URLSearchParams(link.target.split('?')[1]))) })
      const j = await r.json() as { state?: string; error?: string }
      if (r.ok && j.state === 'ready') setCheck({ path: link.path, state: 'ready', stats: now?.stats ?? null })
      else setNote({ path: link.path, text: j.error || 'Shopify did not make the short link. The full link works.' })
    } catch { setNote({ path: link.path, text: 'Shopify did not answer. The full link works.' }) }
    setMaking(false)
  }

  const opens = !category ? <>Opens the <b>{label(pick.gender)}</b> page</>
    : !row ? <>Opens on <b>{category.name}</b></>
    : !colour ? <>Opens on <b>{category.name}</b>, <b>{row.title}</b> first</>
    : <><b>{colour.colour}</b> is the first card, in <b>{row.title}</b>, on <b>{category.name}</b></>
  // Shopify counts what the address contains, so a page, category or style also counts the links inside it.
  const counted = colour ? '' : `, all ${row ? 'its colours' : category ? `${label(pick.gender)} ${category.name} links` : `${label(pick.gender)} links`} together`
  const photo = colour?.image ?? row?.colours.find(c => c.image)?.image ?? category?.image

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <h1 className="sr-only sm:hidden">Ad links</h1>
      <div className="hidden sm:block"><PageHero
        glyph="clipboard"
        title="Ad links"
        text="Pick the product in the ad. Its link opens Risk Free Shopping with that product first."
        actions={<button className="k-btn" type="button" disabled={refreshing} onClick={() => load(true)}><RefreshCw size={14} aria-hidden="true" />{refreshing ? 'Reading stock…' : 'Refresh stock'}</button>}
      /></div>

      {error && (
        <Panel title="The page did not load">
          <div className="flex flex-wrap items-center gap-3" role="alert">
            <p className="k-ps m-0 flex-1">{error}</p>
            <button className="k-btn" type="button" disabled={refreshing} onClick={() => load(true)}>Try again</button>
          </div>
        </Panel>
      )}
      {!categories && !error && (
        <div className="grid gap-5" role="status" aria-label="Loading products">
          <Skeleton height="46px" borderRadius="14px" />
          <Skeleton height="180px" borderRadius="22px" />
          <Skeleton height="420px" borderRadius="22px" />
        </div>
      )}

      {categories && <>
        <div className="grid gap-2">
          <div className="flex items-center gap-2">
          <div className="k-search min-w-0 flex-1 [&_input]:!outline-none" /* the pill shows focus */>
            <SearchSuggest value={q} onChange={setQ} onPick={s => choose(s.pick, true)} pool={pool} placeholder="e.g. mint green short kurta women" ariaLabel="Search a colour, style or category" />
          </div>
          <button className="k-icon-btn sm:!hidden" type="button" aria-label="Refresh stock" disabled={refreshing} onClick={() => load(true)}><RefreshCw size={16} aria-hidden="true" className={refreshing ? 'animate-spin motion-reduce:animate-none' : ''} /></button>
          </div>
          {nothing && <p className="k-ps m-0" role="status">Nothing on the page matches “{q.trim()}”. Sold-out colours are not on it.</p>}
        </div>

        <div ref={result} className="scroll-mt-20">
          <Panel title="Link">
            <div className="flex min-w-0 gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- Shopify already serves the exact size */}
              {photo && <img src={photo} alt="" width={84} height={112} className="hidden h-28 w-[84px] shrink-0 rounded-[12px] object-cover sm:block" />}
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <p className="m-0 text-[15px] leading-snug">{opens}</p>
                <p className="m-0 rounded-[12px] border border-[var(--k-line-2)] bg-[var(--k-chip-bg)] px-3 py-2.5 text-[13px] leading-relaxed [font-family:var(--k-mono)] [overflow-wrap:anywhere]" data-link>{short}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:[&>.k-btn]:flex-1 max-sm:[&>.k-btn]:justify-center">
                  <button className="k-btn k-btn--y" type="button" disabled={!now} onClick={copy}>{copied === url ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied === url ? 'Copied' : 'Copy link'}</button>
                  {now ? <a className="k-btn" href={url} target="_blank" rel="noreferrer">Open <ExternalLink size={13} aria-hidden="true" /></a> : <button className="k-btn" type="button" disabled>Open</button>}
                  {now?.state === 'missing' && !message && <button className="k-btn max-sm:!basis-full" type="button" disabled={making} onClick={make}>{making ? 'Making…' : 'Make short link'}</button>}
                  {now && <Status tone={STATE[now.state].tone}>{STATE[now.state].text}</Status>}
                  {now && <span className="k-ps">{!now.stats ? 'Visits could not be read.' : now.stats.visits ? `${num.format(now.stats.visits)} visits, ${num.format(now.stats.addedToBag)} added to bag in 30 days${counted}` : 'No visits in the last 30 days.'}</span>}
                </div>
                <p className="k-ps m-0 empty:hidden" role="status">{message}</p>
              </div>
            </div>
          </Panel>
        </div>

        <Panel title="Pick the product">
          <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
            <div className="k-seg max-sm:w-full max-sm:[&>button]:flex-1" role="group" aria-label="Women or Men">
              {GENDERS.map(g => <button key={g.id} type="button" className={pick.gender === g.id ? 'on' : ''} aria-pressed={pick.gender === g.id} onClick={() => pick.gender !== g.id && choose({ gender: g.id })}>{g.label}</button>)}
            </div>

            <Slider label="Category" picked={`${pick.gender}/${pick.cat}`}>
              {categories.filter(c => c.gender === pick.gender).map(c => (
                <button key={c.slug} type="button" aria-pressed={category === c} onClick={() => choose({ gender: pick.gender, cat: c.slug })} /* 4.5 circles on a phone: the cut one shows there is more */ className="flex w-[76px] max-sm:w-[calc((100vw-50px)/4.5-8px)] shrink-0 cursor-pointer flex-col items-center gap-2 border-0 bg-transparent p-1 text-[12px] text-[var(--k-ink)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.image} alt="" width={64} height={64} className={`aspect-square h-auto w-full max-w-16 rounded-full object-cover ${category === c ? 'outline outline-2 outline-offset-2 outline-[var(--k-ink)]' : ''}`} />
                  <span className={`text-center leading-tight ${category === c ? 'font-semibold' : ''}`}>{c.name}</span>
                </button>
              ))}
            </Slider>

            {!category && <p className="k-ps m-0">Pick a category to see its styles.</p>}
            {category && (
              <section className="grid min-w-0 gap-3">
                <h3 className="k-cap m-0">Style</h3>
                <Slider label="Style" picked={`${pick.cat}/${pick.style}`} wrap>
                  {category.rows.map(r => {
                    const live = r.colours.filter(c => c.stock > 0).length
                    return <button key={r.slug} type="button" className={`k-btn${row === r ? ' on' : ''}`} aria-pressed={row === r} disabled={!live} title={`${r.code} · ${live ? colours(live) : 'sold out'}`} onClick={() => choose({ gender: pick.gender, cat: category.slug, style: r.slug })}>{r.title}<span className="tabular-nums opacity-70">{live || 'Sold out'}</span></button>
                  })}
                </Slider>
                {category.missing.length > 0 && <p className="k-ps m-0">No row on the page, so no link: {category.missing.map(m => `${m.title} ${m.code} (${colours(m.colours)})`).join(', ')}.</p>}
              </section>
            )}
            {category && row && (
              <section className="grid min-w-0 gap-3">
                <h3 className="k-cap m-0">Colour</h3>
                <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
                  {row.colours.map(c => (
                    <li key={c.handle} className="min-w-0">
                      <button type="button" disabled={!c.stock} aria-pressed={colour === c} onClick={() => choose({ gender: pick.gender, cat: category.slug, style: row.slug, item: c.slug }, true)}
                        className={`flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-[14px] border bg-[var(--k-paper)] p-0 text-left text-[var(--k-ink)] disabled:cursor-not-allowed disabled:opacity-60 ${colour === c ? 'border-[var(--k-ink)] shadow-[0_0_0_1px_var(--k-ink)]' : 'border-[var(--k-line-2)] hover:border-[var(--k-line-hover)]'}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {c.image ? <img src={c.image} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover" /> : <span className="grid aspect-[3/4] w-full place-items-center bg-[var(--k-chip-bg)] text-[12px]">No photo</span>}
                        <span className="flex flex-1 flex-col gap-0.5 px-3 py-2.5">
                          <span className="text-[13px] font-semibold leading-tight">{c.colour}</span>
                          <span className={`text-[12px] leading-snug ${c.stock && c.sizes.length > 2 ? 'text-[var(--k-mute)]' : 'text-[var(--k-rust)]'}`}>{sizeText(c)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </Panel>
      </>}
    </div>
  )
}
