'use client'

import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Copy, ExternalLink, RefreshCw } from 'lucide-react'
import { IdChip, PageHero, Panel, Status, type StatusTone } from '@/components/kit'
import Skeleton from '@/components/ui/Skeleton'
import { buildLink, STORE_URL, type AdCategory, type AdColour, type AdRow, type Gender, type MissingStyle } from '@/lib/ad-links'
import { cdnImg } from '@/lib/cdn'
import { searchOptions } from '@/lib/ad-links-search'
import { foldText } from '@/lib/search/fuzzy'

type Picked = { gender: Gender; cat?: string; style?: string; item?: string }
type LinkCheck = { path: string; state: 'ready' | 'missing' | 'different' | 'unknown'; stats: { visits: number; addedToBag: number } | null }
/** One line of a dropdown. `off` says why it cannot be picked. */
interface Option { id: string; group?: string; code?: string; title: string; meta?: string; warn?: boolean; image?: string | null; round?: boolean; off?: string; hay: string; key?: string; pick?: Picked }

const num = new Intl.NumberFormat('en-IN')
const label = (g: Gender) => (g === 'women' ? 'Women' : 'Men')
const colours = (n: number) => `${num.format(n)} ${n === 1 ? 'colour' : 'colours'}`
const idOf = (p: Picked) => [p.gender, p.cat, p.style, p.item].filter(Boolean).join('/')
const query = (p: Picked) => new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1])).toString()
const sizeText = (c: AdColour) => (c.sizes.length <= 2 ? `Only ${c.sizes.join(', ')} left` : `${c.sizes[0]} – ${c.sizes[c.sizes.length - 1]} · ${num.format(c.stock)} in stock`)
const codesOf = (r: AdRow) => [r.code, ...r.also].join(' ')
/** How many lines a dropdown draws at once; typing narrows the rest. Above the number of codes (about 100), so no code is ever cut off. */
const LIMIT = 250

const STATE: Record<LinkCheck['state'], { tone: StatusTone; text: string }> = {
  ready: { tone: 'ok', text: 'Short link works' },
  missing: { tone: 'warn', text: 'Not live yet. Copy link gives the long address, which works today.' },
  different: { tone: 'warn', text: 'Still opens the older page. Copy link gives the long address, which works today.' },
  unknown: { tone: 'muted', text: 'Could not check it. Copy link gives the long address, which works.' },
}

/** Product codes in the page's own order, then whole pages and categories, then the codes the page has no row for. */
function codeOptions(categories: readonly AdCategory[], missing: readonly MissingStyle[]): Option[] {
  const rows = categories.flatMap(c => c.rows.map((r): Option => {
    const live = r.colours.filter(x => x.stock > 0)
    return {
      id: idOf({ gender: c.gender, cat: c.slug, style: r.slug }), group: `${label(c.gender)} · ${c.name}`, code: r.code, title: `${label(c.gender)} ${r.title}`,
      meta: colours(live.length) + (r.also.length ? ` · with ${r.also.join(', ')}` : ''), off: live.length ? undefined : 'Sold out: the page hides it', image: (live[0] ?? r.colours[0])?.image,
      hay: foldText(`${codesOf(r)} ${label(c.gender)} ${r.title} ${c.name}`), key: foldText(codesOf(r)), pick: { gender: c.gender, cat: c.slug, style: r.slug },
    }
  }))
  const pages = (['women', 'men'] as const).map((g): Option => ({ id: g, group: 'Whole page or category', title: `${label(g)} page`, meta: 'Opens on the best-selling category', hay: foldText(`${label(g)} page whole`), pick: { gender: g } }))
  const cats = categories.map((c): Option => ({ id: idOf({ gender: c.gender, cat: c.slug }), group: 'Whole page or category', title: `${label(c.gender)} ${c.name}`, meta: `${c.rows.length} styles`, image: c.image, round: true, hay: foldText(`${label(c.gender)} ${c.name} category`), pick: { gender: c.gender, cat: c.slug } }))
  const out = missing.map((m): Option => ({ id: `none/${m.code}`, group: 'Not on the page, so no link', code: m.code, title: m.title, off: `${colours(m.colours)}, the page does not show them`, image: m.image, hay: foldText(`${m.code} ${m.title}`), key: foldText(m.code) }))
  return [...rows, ...pages, ...cats, ...out]
}

/** Products of what the first dropdown holds: one code, one category, one gender, or everything. */
function nameOptions(categories: readonly AdCategory[], pick: Picked | null): Option[] {
  const list = categories.filter(c => (!pick || c.gender === pick.gender) && (!pick?.cat || c.slug === pick.cat))
  const one = !!pick?.style
  const out = list.flatMap(c => c.rows.filter(r => !one || r.slug === pick?.style).flatMap(r => r.colours.map((x): Option => ({
    id: idOf({ gender: c.gender, cat: c.slug, style: r.slug, item: x.slug }), group: one ? undefined : `${r.code} · ${label(c.gender)} ${r.title}`, title: x.name,
    meta: sizeText(x), warn: x.sizes.length <= 2, off: x.stock ? undefined : 'Sold out: the page hides it', image: x.image,
    hay: foldText(`${x.name} ${codesOf(r)} ${label(c.gender)}`), key: foldText(codesOf(r)), pick: { gender: c.gender, cat: c.slug, style: r.slug, item: x.slug },
  }))))
  if (!one || !pick) return out
  return [{ id: idOf({ ...pick, item: undefined }), title: 'All colours of this style', meta: 'Its row comes first, best seller in front', hay: foldText('all colours style'), pick: { ...pick, item: undefined } }, ...out]
}

function Swatch({ src, round }: { src?: string | null; round?: boolean }) {
  const box = round ? 'h-10 w-10 rounded-full' : 'h-12 w-9 rounded-[8px]'
  return (
    <span className="grid w-10 shrink-0 place-items-center" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- Shopify serves the exact size */}
      {src ? <img src={cdnImg(src, 40, 2.5)} alt="" loading="lazy" className={`${box} object-cover`} /> : <span className={`${box} border border-dashed border-[var(--k-line)] bg-[var(--k-chip-bg)]`} />}
    </span>
  )
}

/** Dropdown with a photo on every line and forgiving type-to-search. ↑ ↓ Enter Esc. `rest`: searched when what was typed is not in `options`. */
function PickList({ label: name, placeholder, options, rest, value, onPick, action }: { label: string; placeholder: string; options: readonly Option[]; rest?: readonly Option[]; value: string; onPick: (o: Option) => void; action?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  const chosen = options.find(o => o.id === value)
  const found = useMemo(() => {
    const own = searchOptions(options, q)
    return own.length || !rest ? own : searchOptions(rest, q)
  }, [options, rest, q])
  const shown = found.slice(0, LIMIT)

  const shut = useCallback(() => { setOpen(false); setQ('') }, [])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) shut() }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open, shut])
  // Opening shows the picked line in the middle of the list; the arrows keep the lit line in view. Only the list scrolls, never the page.
  const list = useRef<HTMLUListElement>(null)
  const centre = useRef(false)
  useEffect(() => {
    const box = list.current, line = document.getElementById(`${id}-${active}`)
    if (!open || !box || !line) return
    const top = line.offsetTop - box.offsetTop
    if (centre.current) box.scrollTop = top - (box.clientHeight - line.offsetHeight) / 2
    else if (top < box.scrollTop) box.scrollTop = top
    else if (top + line.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + line.offsetHeight - box.clientHeight
    centre.current = false
  }, [open, active, id])
  // A phone keeps its keyboard down until the box is tapped: the list is short enough to scroll.
  const focus = useCallback((el: HTMLInputElement | null) => { if (el && !window.matchMedia('(pointer: coarse)').matches) el.focus() }, [])

  const show = () => { centre.current = true; setOpen(true); setActive(Math.max(0, options.slice(0, LIMIT).findIndex(o => o.id === value))) }
  const close = () => { shut(); trigger.current?.focus() }
  const take = (o?: Option) => { if (o && !o.off) { onPick(o); close() } }
  const move = (step: number) => {
    let i = active
    for (let n = 0; n < shown.length; n++) { i = (i + step + shown.length) % shown.length; if (!shown[i].off) break }
    setActive(i)
  }

  return (
    <div ref={root} className="relative min-w-0">
      <div className="mb-1.5 flex min-h-7 items-center justify-between gap-2"><span className="k-cap" id={`${id}-n`}>{name}</span>{action}</div>
      <button ref={trigger} type="button" aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-n ${id}-v`}
        onClick={() => (open ? close() : show())} onKeyDown={e => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); show() } }}
        className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 rounded-[14px] border border-[var(--k-line)] bg-[var(--k-paper)] px-3 py-1.5 text-left text-[14px] text-[var(--k-ink)] outline-none hover:border-[var(--k-line-hover)] focus-visible:border-[var(--k-y-line)] focus-visible:shadow-[0_0_0_3px_var(--k-halo)]">
        {chosen ? <>
          <Swatch src={chosen.image} round={chosen.round} />
          <span id={`${id}-v`} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold leading-snug [overflow-wrap:anywhere]">{chosen.code && <IdChip>{chosen.code}</IdChip>}{chosen.title}</span>
        </> : <span id={`${id}-v`} className="min-w-0 flex-1 text-[var(--k-mute)]">{placeholder}</span>}
        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-[var(--k-mute)] transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute inset-x-0 top-[calc(100%+6px)] z-50 flex max-h-[min(60dvh,440px)] flex-col overflow-hidden rounded-[14px] border border-[var(--k-line)] bg-[var(--k-paper)] shadow-[0_18px_40px_-18px_rgba(44,36,32,.35)]" data-list>
          <input ref={focus} value={q} placeholder="Type to search" aria-label={`Search ${name.toLowerCase()}`} role="combobox" aria-expanded aria-controls={`${id}-l`} aria-autocomplete="list" aria-activedescendant={shown[active] ? `${id}-${active}` : undefined}
            className="m-2 min-h-11 shrink-0 rounded-[10px] border border-[var(--k-line)] bg-transparent px-3 text-[14px] text-[var(--k-ink)] outline-none focus:border-[var(--k-y-line)] focus:shadow-[0_0_0_3px_var(--k-halo)]"
            onChange={e => { setQ(e.target.value); setActive(0) }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
              else if (e.key === 'Enter') { e.preventDefault(); take(shown[active]) }
              else if (e.key === 'Escape') { e.preventDefault(); close() }
            }} />
          <ul ref={list} id={`${id}-l`} role="listbox" aria-labelledby={`${id}-n`} className="m-0 min-h-0 flex-1 list-none overflow-y-auto px-2 pb-2 pt-0">
            {shown.map((o, i) => (
              <Fragment key={o.id}>
                {o.group && o.group !== shown[i - 1]?.group && <li role="presentation" className="k-cap px-2 pb-1.5 pt-3">{o.group}</li>}
                <li id={`${id}-${i}`} role="option" aria-selected={o.id === value} aria-disabled={!!o.off} onMouseEnter={() => !o.off && setActive(i)} onClick={() => take(o)}
                  className={`flex min-h-14 items-center gap-3 rounded-[10px] px-2 py-1 ${o.off ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${i === active && !o.off ? 'bg-[var(--k-halo)]' : ''}`}>
                  <Swatch src={o.image} round={o.round} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-semibold leading-snug [overflow-wrap:anywhere]">{o.code && <IdChip>{o.code}</IdChip>}{o.title}</span>
                    <span className={`block text-[12px] leading-snug ${o.off || o.warn ? 'text-[var(--k-rust)]' : 'text-[var(--k-mute)]'}`}>{o.off ?? o.meta}</span>
                  </span>
                  {o.id === value && <Check size={16} aria-hidden="true" className="shrink-0" />}
                </li>
              </Fragment>
            ))}
            {!shown.length && <li role="presentation" className="k-ps px-2 py-4">Nothing matches “{q.trim()}”.</li>}
            {found.length > shown.length && <li role="presentation" className="k-ps px-2 py-3">Showing {shown.length} of {num.format(found.length)}. Type to narrow.</li>}
          </ul>
        </div>
      )}
    </div>
  )
}

export default function AdLinksPage() {
  const [categories, setCategories] = useState<AdCategory[] | null>(null)
  const [missing, setMissing] = useState<MissingStyle[]>([])
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [pick, setPick] = useState<Picked | null>(null)
  const [check, setCheck] = useState<LinkCheck | null>(null)
  const [copied, setCopied] = useState('')
  const [making, setMaking] = useState(false)
  const [note, setNote] = useState<{ path: string; text: string } | null>(null)

  const load = useCallback(async (fresh = false) => {
    setRefreshing(true)
    try {
      const r = await fetch(`/api/ad-links${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' })
      const j = await r.json() as { categories?: AdCategory[]; missing?: MissingStyle[]; error?: string }
      if (!r.ok || !j.categories) throw new Error(j.error)
      setCategories(j.categories); setMissing(j.missing ?? []); setError('')
    } catch (e) { setError((e instanceof Error && e.message) || 'Could not read the page from Shopify.') }
    setRefreshing(false)
  }, [])
  useEffect(() => {
    // The pick is kept in the address, so a refresh or a shared address opens the same product.
    const p = Object.fromEntries(new URLSearchParams(window.location.search)) as Partial<Picked>
    if (p.gender === 'men' || p.gender === 'women') setPick({ gender: p.gender, cat: p.cat, style: p.style, item: p.item })
    load()
  }, [load])

  const category = categories?.find(c => c.gender === pick?.gender && c.slug === pick?.cat)
  const row = category?.rows.find(r => r.slug === pick?.style)
  const colour = row?.colours.find(c => c.slug === pick?.item)
  const link = useMemo(() => (pick ? buildLink(pick.gender, category, row, colour) : null), [pick, category, row, colour])
  const codes = useMemo(() => codeOptions(categories ?? [], missing), [categories, missing])
  const names = useMemo(() => nameOptions(categories ?? [], pick), [categories, pick])
  const allNames = useMemo(() => nameOptions(categories ?? [], null), [categories])

  const choose = (next: Picked) => { setPick(next); window.history.replaceState(null, '', `?${query(next)}`) }

  useEffect(() => {
    if (!categories || !link) return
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

  const now = link && check?.path === link.path ? check : null
  // The address for the ad is always the short one. Until Shopify has it, Copy and Open use the long address, which works today.
  const short = link ? STORE_URL + link.path : ''
  const works = now?.state === 'ready'
  const url = link ? (works ? short : STORE_URL + link.target) : ''
  const message = link && note?.path === link.path ? note.text : ''

  async function copy() {
    if (!link) return
    try { await navigator.clipboard.writeText(url); setCopied(url); window.setTimeout(() => setCopied(''), 2000) }
    catch { setNote({ path: link.path, text: 'Copy did not work here. Select the link and copy it.' }) }
  }
  async function make() {
    if (!link) return
    setMaking(true)
    try {
      const r = await fetch('/api/ad-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new URLSearchParams(link.target.split('?')[1]))) })
      const j = await r.json() as { state?: string; error?: string }
      if (r.ok && j.state === 'ready') setCheck({ path: link.path, state: 'ready', stats: now?.stats ?? null })
      else setNote({ path: link.path, text: j.error || 'Shopify did not make the short link. The long address works.' })
    } catch { setNote({ path: link.path, text: 'Shopify did not answer. The long address works.' }) }
    setMaking(false)
  }

  const opens = !pick ? null
    : !category ? <>Opens the <b>{label(pick.gender)}</b> page</>
    : !row ? <>Opens on <b>{category.name}</b></>
    : !colour ? <>Opens on <b>{category.name}</b>, <b>{row.title}</b> first</>
    : <><b>{colour.colour}</b> is the first card, in <b>{row.title}</b>, on <b>{category.name}</b></>
  // Shopify counts what the address contains, so a page, category or style also counts the links inside it.
  const counted = !pick || colour ? '' : `, all ${row ? 'its colours' : category ? `${label(pick.gender)} ${category.name} links` : `${label(pick.gender)} links`} together`
  const photo = colour?.image ?? row?.colours.find(c => c.image)?.image ?? category?.image
  const refresh = (
    <button className="k-icon-btn sm:!hidden" type="button" aria-label="Refresh stock" disabled={refreshing} onClick={() => load(true)}>
      <RefreshCw size={16} aria-hidden="true" className={refreshing ? 'animate-spin motion-reduce:animate-none' : ''} />
    </button>
  )

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <h1 className="sr-only sm:hidden">Ad links</h1>
      <div className="hidden sm:block">
        <PageHero
          glyph="clipboard"
          title="Ad links"
          text="Pick the product in the ad. Its link opens Risk Free Shopping with that product first."
          actions={<button className="k-btn" type="button" disabled={refreshing} onClick={() => load(true)}><RefreshCw size={14} aria-hidden="true" />{refreshing ? 'Reading stock…' : 'Refresh stock'}</button>}
        />
      </div>

      {error && (
        <Panel title="The page did not load">
          <div className="flex flex-wrap items-center gap-3" role="alert">
            <p className="k-ps m-0 flex-1">{error}</p>
            <button className="k-btn" type="button" disabled={refreshing} onClick={() => load(true)}>Try again</button>
          </div>
        </Panel>
      )}
      {!categories && !error && (
        <div className="grid gap-4 sm:gap-6" role="status" aria-label="Loading products">
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4"><Skeleton height="60px" borderRadius="14px" /><Skeleton height="60px" borderRadius="14px" /></div>
          <Skeleton height="180px" borderRadius="22px" />
        </div>
      )}

      {categories && <>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <PickList label="Product code" placeholder="Pick a code" options={codes} value={pick ? idOf({ ...pick, item: undefined }) : ''} onPick={o => o.pick && choose(o.pick)} action={refresh} />
          <PickList label="Product name" placeholder={row ? 'Pick a product' : 'Or search by product name'} options={names} rest={allNames} value={pick?.style ? idOf(pick) : ''} onPick={o => o.pick && choose(o.pick)} />
        </div>

        <Panel title="Link">
          {!link ? <p className="k-ps m-0">Pick a product code or a product name. Its link shows here.</p> : (
            <div className="flex min-w-0 gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- Shopify serves the exact size */}
              {photo && <img src={cdnImg(photo, 84, 2.5)} alt="" width={84} height={112} className="hidden h-28 w-[84px] shrink-0 rounded-[12px] object-cover sm:block" />}
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <p className="m-0 text-[15px] leading-snug">{opens}</p>
                <p className="m-0 rounded-[12px] border border-[var(--k-line-2)] bg-[var(--k-chip-bg)] px-3 py-2.5 text-[13px] leading-relaxed [font-family:var(--k-mono)] [overflow-wrap:anywhere]" data-link>{short}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:[&>.k-btn]:flex-1 max-sm:[&>.k-btn]:justify-center [&>.k-btn]:whitespace-nowrap">
                  <button className="k-btn k-btn--y" type="button" disabled={!now} onClick={copy}>{copied === url ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied === url ? 'Copied' : 'Copy link'}</button>
                  {now ? <a className="k-btn" href={url} target="_blank" rel="noreferrer">Open <ExternalLink size={13} aria-hidden="true" /></a> : <button className="k-btn" type="button" disabled>Open</button>}
                  {now?.state === 'missing' && !message && <button className="k-btn max-sm:!basis-full" type="button" disabled={making} onClick={make}>{making ? 'Making…' : 'Make short link'}</button>}
                  {now && <Status tone={STATE[now.state].tone}>{STATE[now.state].text}</Status>}
                  {now && <span className="k-ps">{!now.stats ? 'Visits could not be read.' : now.stats.visits ? `${num.format(now.stats.visits)} visits, ${num.format(now.stats.addedToBag)} added to bag in 30 days${counted}` : 'No visits in the last 30 days.'}</span>}
                </div>
                <p className="k-ps m-0 empty:hidden" role="status">{message}</p>
              </div>
            </div>
          )}
        </Panel>

        {missing.length > 0 && (
          <Panel title="Not on the page">
            <p className="k-ps m-0 mb-3">{missing.length === 1 ? 'This style has' : `These ${missing.length} styles have`} stock in Non Flash Sale, but Risk Free Shopping does not show {missing.length === 1 ? 'it' : 'them'}, so an ad cannot link to {missing.length === 1 ? 'it' : 'them'}. Ask the website team to add a style.</p>
            <ul className="m-0 grid list-none gap-x-6 gap-y-1 p-0 sm:grid-cols-2" data-missing>
              {missing.map(m => (
                <li key={m.code} className="flex min-h-14 min-w-0 items-center gap-3 py-1">
                  <Swatch src={m.image} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-semibold leading-snug [overflow-wrap:anywhere]"><IdChip>{m.code}</IdChip>{m.title}</span>
                    <span className="block text-[12px] leading-snug text-[var(--k-mute)]">{colours(m.colours)} · {num.format(m.stock)} in stock</span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </>}
    </div>
  )
}
