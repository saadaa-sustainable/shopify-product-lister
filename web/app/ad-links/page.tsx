'use client'

import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Copy, ExternalLink, Plus, RefreshCw, X } from 'lucide-react'
import { IdChip, PageHero, Panel, Status, StickyTabs, type StatusTone } from '@/components/kit'
import { CollectionPicker } from '@/components/ui/CollectionPicker'
import { Modal } from '@/components/ui/Modal'
import Skeleton from '@/components/ui/Skeleton'
import { buildLink, describeLink, GROUPED_PAGES, groupOfPage, PAGE_GROUPS, RFS_PAGE, BUILT_IN_PAGES, STORE_URL, type AdCategory, type AdColour, type AdPage, type AdRow, type Gender, type MissingStyle, type Opens, type PageGroup } from '@/lib/ad-links'
import { cdnImg } from '@/lib/cdn'
import { searchOptions } from '@/lib/ad-links-search'
import { foldText } from '@/lib/search/fuzzy'

type Picked = { gender: Gender; cat?: string; style?: string; item?: string }
type LinkCheck = { path: string; state: 'ready' | 'missing' | 'different' | 'unknown'; stats: { visits: number; addedToBag: number } | null }
/** The categories a page shows, what its links open, and the styles it leaves out. */
interface Catalogue { page: string; opens: Opens; categories: AdCategory[]; missing: MissingStyle[] }
/** What adding a collection as a tab would show. Nothing is saved until the team presses Save. */
interface PageCheck { page: AdPage; opens: Opens; categories: number; codes: number; products: number; noCategory: number; noCode: number; noGender: number; missing: MissingStyle[] }
/** One line of a dropdown. `off` says why it cannot be picked. */
interface Option { id: string; group?: string; code?: string; title: string; meta?: string; warn?: boolean; image?: string | null; round?: boolean; off?: string; hay: string; key?: string; pick?: Picked }

const num = new Intl.NumberFormat('en-IN')
const label = (g: Gender) => (g === 'women' ? 'Women' : 'Men')
const colours = (n: number) => `${num.format(n)} ${n === 1 ? 'colour' : 'colours'}`
const idOf = (p: Picked) => [p.gender, p.cat, p.style, p.item].filter(Boolean).join('/')
/** The address of this page and choice: ?page= only for a saved tab or the Winter Wear tab, so Risk Free Shopping keeps its old address. */
const addressOf = (id: string, p?: Partial<Picked> | null) => new URLSearchParams([...(id === RFS_PAGE.id ? [] : [['page', id]]), ...Object.entries(p ?? {}).filter((e): e is [string, string] => !!e[1])]).toString()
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

const isGroup = (id: string) => PAGE_GROUPS.some(g => g.id === id)
/** The pages of a tab that holds several. */
const pageOptions = (group: PageGroup): Option[] => group.pages.map(p => ({ id: p.id, group: label(p.gender ?? 'women'), title: p.title, meta: `saadaa.in/collections/${p.id}`, hay: foldText(`${p.title} ${p.id.replace(/-/g, ' ')}`) }))

/** Product codes in the page's own order, then whole pages and categories, then the codes the page has no row for. `page`: a page of one gender, picked first. */
function codeOptions(categories: readonly AdCategory[], missing: readonly MissingStyle[], page: AdPage): Option[] {
  const one = page.gender
  const heading = (c: AdCategory) => (!one ? `${label(c.gender)} · ${c.name}` : page.kind === 'category' ? undefined : c.name)
  const rows = categories.flatMap(c => c.rows.map((r): Option => {
    const live = r.colours.filter(x => x.stock > 0 && !x.hidden)
    return {
      id: idOf({ gender: c.gender, cat: c.slug, style: r.slug }), group: heading(c), code: r.code, title: `${label(c.gender)} ${r.title}`,
      meta: colours(live.length) + (r.also.length ? ` · with ${r.also.join(', ')}` : ''), off: live.length ? undefined : 'Sold out: the page hides it', image: (live[0] ?? r.colours[0])?.image,
      hay: foldText(`${codesOf(r)} ${label(c.gender)} ${r.title} ${c.name}`), key: foldText(codesOf(r)), pick: { gender: c.gender, cat: c.slug, style: r.slug },
    }
  }))
  const pages = (one ? [one] : ['women', 'men'] as const).map((g): Option => ({ id: g, group: 'Whole page or category', title: one ? `The whole ${page.title} page` : `${label(g)} page`, meta: 'Opens the page', hay: foldText(`${label(g)} page whole`), pick: { gender: g } }))
  const cats = categories.map((c): Option => ({ id: idOf({ gender: c.gender, cat: c.slug }), group: 'Whole page or category', title: `${label(c.gender)} ${c.name}`, meta: `${c.rows.length} styles`, image: c.image, round: true, hay: foldText(`${label(c.gender)} ${c.name} category`), pick: { gender: c.gender, cat: c.slug } }))
  const out = missing.filter(m => m.code).map((m): Option => ({ id: `none/${m.code}`, group: 'Not on the page, so no link', code: m.code, title: m.title, off: `${colours(m.colours)}, the page does not show them`, image: m.image, hay: foldText(`${m.code} ${m.title}`), key: foldText(m.code) }))
  return [...rows, ...pages, ...(page.kind === 'category' ? [] : cats), ...out]
}

/** Products of what the first dropdown holds: one code, one category, one gender, or everything. */
function nameOptions(categories: readonly AdCategory[], pick: Picked | null): Option[] {
  const list = categories.filter(c => (!pick || c.gender === pick.gender) && (!pick?.cat || c.slug === pick.cat))
  const one = !!pick?.style
  const out = list.flatMap(c => c.rows.filter(r => !one || r.slug === pick?.style).flatMap(r => r.colours.map((x): Option => ({
    id: idOf({ gender: c.gender, cat: c.slug, style: r.slug, item: x.slug }), group: one ? undefined : `${r.code} · ${label(c.gender)} ${r.title}`, title: x.name,
    meta: sizeText(x), warn: x.sizes.length <= 2, off: x.stock ? x.hidden : 'Sold out: the page hides it', image: x.image,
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

/** Dropdown with a photo on every line (`plain`: no photos) and forgiving type-to-search. ↑ ↓ Enter Esc. `rest`: searched when what was typed is not in `options`. */
function PickList({ label: name, placeholder, options, rest, value, onPick, action, disabled, plain }: { label: string; placeholder: string; options: readonly Option[]; rest?: readonly Option[]; value: string; onPick: (o: Option) => void; action?: ReactNode; disabled?: boolean; plain?: boolean }) {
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
      <button ref={trigger} type="button" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-n ${id}-v`}
        onClick={() => (open ? close() : show())} onKeyDown={e => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); show() } }}
        className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 rounded-[14px] border border-[var(--k-line)] bg-[var(--k-paper)] px-3 py-1.5 text-left text-[14px] text-[var(--k-ink)] outline-none hover:border-[var(--k-line-hover)] focus-visible:border-[var(--k-y-line)] focus-visible:shadow-[0_0_0_3px_var(--k-halo)] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-[var(--k-line)]">
        {chosen ? <>
          {!plain && <Swatch src={chosen.image} round={chosen.round} />}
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
                  {!plain && <Swatch src={o.image} round={o.round} />}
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

/** What a checked collection gives: the counts and the products left out, with the reason for each. */
function CheckResult({ check }: { check: PageCheck }) {
  const counts: [string, number][] = [['Categories', check.categories], ['Codes', check.codes], ['Products', check.products], ['No category', check.noCategory], ['No code or gender', check.noCode + check.noGender]]
  return (
    <div className="flex flex-col gap-3">
      <dl className="m-0 grid grid-cols-2 gap-2 sm:grid-cols-5" data-check>
        {counts.map(([k, v]) => (
          <div key={k} className="rounded-[12px] border border-[var(--k-line-2)] bg-[var(--k-chip-bg)] px-3 py-2.5">
            <dt className="k-ps m-0">{k}</dt>
            <dd className="m-0 text-[20px] font-semibold tabular-nums">{num.format(v)}</dd>
          </div>
        ))}
      </dl>
      <p className="k-ps m-0">{check.opens === 'only' ? 'Its links show only the style or colour they name, on the plain product grid.' : 'Its links open the page top: this page does not read the product in the address yet.'}</p>
      {check.missing.length > 0 && (
        <ul className="m-0 grid list-none gap-x-6 gap-y-1 p-0 sm:grid-cols-2" data-left-out>
          {check.missing.map(m => (
            <li key={`${m.code}|${m.why}`} className="flex min-h-12 min-w-0 items-center gap-3 py-1">
              <Swatch src={m.image} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-semibold leading-snug [overflow-wrap:anywhere]">{m.code && <IdChip>{m.code}</IdChip>}{m.title}</span>
                <span className="block text-[12px] leading-snug text-[var(--k-rust)]">{colours(m.colours)} · {m.why} · {num.format(m.stock)} in stock</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function AdLinksPage() {
  const [pages, setPages] = useState<AdPage[]>([...BUILT_IN_PAGES])
  const [pagesError, setPagesError] = useState('')
  const [pageId, setPageId] = useState(RFS_PAGE.id)
  const [cat, setCat] = useState<Catalogue | null>(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [pick, setPick] = useState<Picked | null>(null)
  const [check, setCheck] = useState<LinkCheck | null>(null)
  const [copied, setCopied] = useState('')
  const [making, setMaking] = useState(false)
  const [note, setNote] = useState<{ path: string; text: string } | null>(null)
  const [adding, setAdding] = useState(false)
  const [picked, setPicked] = useState('')
  const [found, setFound] = useState<PageCheck | null>(null)
  const [addBusy, setAddBusy] = useState(false)
  const [addErr, setAddErr] = useState('')
  const [removing, setRemoving] = useState(false)
  const [removeErr, setRemoveErr] = useState('')
  const current = useRef(RFS_PAGE.id)

  const loadPages = useCallback(async () => {
    try {
      const r = await fetch('/api/ad-links/pages', { cache: 'no-store' })
      const j = await r.json() as { pages?: AdPage[]; error?: string | null }
      if (!r.ok || !j.pages) throw new Error('The tabs could not be read.')
      setPages(j.pages); setPagesError(j.error ?? '')
    } catch (e) { setPagesError((e instanceof Error && e.message) || 'The tabs could not be read.') }
  }, [])

  const load = useCallback(async (id: string, fresh = false) => {
    if (isGroup(id)) return   // no page picked yet
    setRefreshing(true)
    try {
      const r = await fetch(`/api/ad-links?${new URLSearchParams({ page: id, ...(fresh ? { fresh: '1' } : {}) })}`, { cache: 'no-store' })
      const j = await r.json() as { opens?: Opens; categories?: AdCategory[]; missing?: MissingStyle[]; error?: string }
      if (!r.ok || !j.categories) throw new Error(j.error)
      if (current.current === id) { setCat({ page: id, opens: j.opens ?? 'category', categories: j.categories, missing: j.missing ?? [] }); setError('') }
    } catch (e) {
      if (current.current === id) setError((e instanceof Error && e.message) || 'Could not read the page from Shopify.')
    }
    setRefreshing(false)
  }, [])

  useEffect(() => {
    // The tab and the pick are kept in the address, so a refresh or a shared address opens the same product.
    const sp = new URLSearchParams(window.location.search)
    const id = sp.get('page') || RFS_PAGE.id
    const p = Object.fromEntries(sp) as Partial<Picked>
    current.current = id
    setPageId(id)
    if (p.gender === 'men' || p.gender === 'women') setPick({ gender: p.gender, cat: p.cat, style: p.style, item: p.item })
    loadPages()
    load(id)
  }, [load, loadPages])

  function switchPage(id: string) {
    if (id === pageId) return
    current.current = id
    setPageId(id); setCat(null); setError(''); setPick(null); setCheck(null); setNote(null)
    window.history.replaceState(null, '', id === RFS_PAGE.id ? window.location.pathname : `?${addressOf(id)}`)
    load(id)
  }

  // The selected tab stays in view on a phone, where the tabs slide sideways.
  const tabsRow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const on = tabsRow.current?.querySelector<HTMLElement>('.k-tab.on'), box = on?.parentElement
    if (on && box) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2
  }, [pageId, pages])

  const group = groupOfPage(pageId)
  const choosing = isGroup(pageId)   // a tab of several pages, none picked yet
  const pageObj = GROUPED_PAGES.find(p => p.id === pageId) ?? pages.find(p => p.id === pageId) ?? RFS_PAGE
  const live = cat && cat.page === pageId ? cat : null
  const categories = live?.categories ?? null
  const missing = live?.missing ?? []
  const opens: Opens = live?.opens ?? 'category'
  const category = categories?.find(c => c.gender === pick?.gender && c.slug === pick?.cat)
  const row = category?.rows.find(r => r.slug === pick?.style)
  const colour = row?.colours.find(c => c.slug === pick?.item)
  const link = useMemo(() => (pick ? buildLink(pick.gender, category, row, colour, pageObj) : null), [pick, category, row, colour, pageObj])
  const codes = useMemo(() => codeOptions(categories ?? [], missing, pageObj), [categories, missing, pageObj])
  const names = useMemo(() => nameOptions(categories ?? [], pick), [categories, pick])
  const allNames = useMemo(() => nameOptions(categories ?? [], null), [categories])

  const choose = (next: Picked) => { setPick(next); window.history.replaceState(null, '', `?${addressOf(pageId, next)}`) }

  useEffect(() => {
    if (!categories || !pick || !link) return
    const stop = new AbortController()
    const t = window.setTimeout(async () => {
      const unknown: LinkCheck = { path: link.path, state: 'unknown', stats: null }
      try {
        const r = await fetch(`/api/ad-links?${addressOf(pageId, pick)}`, { cache: 'no-store', signal: stop.signal })
        setCheck(r.ok ? { path: link.path, ...await r.json() } : unknown)
      } catch { if (!stop.signal.aborted) setCheck(unknown) }
    }, 250)
    return () => { window.clearTimeout(t); stop.abort() }
  }, [link, categories, pick, pageId])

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
    if (!link || !pick) return
    setMaking(true)
    try {
      const r = await fetch('/api/ad-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page: pageId, ...pick }) })
      const j = await r.json() as { state?: string; error?: string }
      if (r.ok && j.state === 'ready') setCheck({ path: link.path, state: 'ready', stats: now?.stats ?? null })
      else setNote({ path: link.path, text: j.error || 'Shopify did not make the short link. The long address works.' })
    } catch { setNote({ path: link.path, text: 'Shopify did not answer. The long address works.' }) }
    setMaking(false)
  }

  async function checkPicked(handle: string) {
    setPicked(handle); setFound(null); setAddErr(''); setAddBusy(true)
    try {
      const r = await fetch(`/api/ad-links/pages?check=${encodeURIComponent(handle)}`, { cache: 'no-store' })
      const j = await r.json() as { check?: PageCheck; error?: string }
      if (!r.ok || !j.check) throw new Error(j.error || 'Could not read that collection.')
      setFound(j.check)
    } catch (e) { setAddErr((e instanceof Error && e.message) || 'Could not read that collection.') }
    setAddBusy(false)
  }
  async function savePicked() {
    if (!found) return
    setAddBusy(true); setAddErr('')
    try {
      const r = await fetch('/api/ad-links/pages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle: found.page.id }) })
      const j = await r.json() as { page?: AdPage; error?: string }
      if (!r.ok || !j.page) throw new Error(j.error || 'The tab was not saved.')
      await loadPages()
      setAdding(false); setFound(null); setPicked('')
      switchPage(j.page.id)
    } catch (e) { setAddErr((e instanceof Error && e.message) || 'The tab was not saved.') }
    setAddBusy(false)
  }
  async function removeTab() {
    setAddBusy(true); setRemoveErr('')
    try {
      const r = await fetch(`/api/ad-links/pages?handle=${encodeURIComponent(pageId)}`, { method: 'DELETE' })
      const j = await r.json() as { error?: string }
      if (!r.ok) throw new Error(j.error || 'The tab was not removed.')
      setRemoving(false)
      await loadPages()
      switchPage(RFS_PAGE.id)
    } catch (e) { setRemoveErr((e instanceof Error && e.message) || 'The tab was not removed.') }
    setAddBusy(false)
  }

  const saved = !pageObj.builtIn
  const refresh = (
    <button className="k-icon-btn sm:!hidden" type="button" aria-label="Refresh stock" disabled={refreshing} onClick={() => load(pageId, true)}>
      <RefreshCw size={16} aria-hidden="true" className={refreshing ? 'animate-spin motion-reduce:animate-none' : ''} />
    </button>
  )
  // Product boxes wait for the page: locked until one is picked and its products are read.
  const wait = choosing ? 'Pick a page first' : !categories ? (error ? 'Not read' : 'Reading products…') : ''
  const picks = <>
    <PickList label="Product code" disabled={!!wait} placeholder={wait || 'Pick a code'} options={codes} value={pick ? idOf({ ...pick, item: undefined }) : ''} onPick={o => o.pick && choose(o.pick)} action={wait ? undefined : refresh} />
    <PickList label="Product name" disabled={!!wait} placeholder={wait || (row ? 'Pick a product' : 'Or search by product name')} options={names} rest={allNames} value={pick?.style ? idOf(pick) : ''} onPick={o => o.pick && choose(o.pick)} />
  </>
  const photo = colour?.image ?? row?.colours.find(c => c.image)?.image ?? category?.image

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <h1 className="sr-only sm:hidden">Ad links</h1>
      <div className="hidden sm:block">
        <PageHero
          glyph="clipboard"
          title="Ad links"
          text="Pick the product in the ad. Its link opens the page with that product first, where the page can do that."
          actions={<button className="k-btn" type="button" disabled={refreshing} onClick={() => load(pageId, true)}><RefreshCw size={14} aria-hidden="true" />{refreshing ? 'Reading stock…' : 'Refresh stock'}</button>}
        />
      </div>

      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1" ref={tabsRow}>
          <StickyTabs label="Pages" items={[...BUILT_IN_PAGES, ...PAGE_GROUPS, ...pages.filter(p => !p.builtIn)].map(p => ({ id: p.id, label: p.title }))} value={group?.id ?? pageId} onChange={id => id !== group?.id && switchPage(id)} />
        </div>
        <button className="k-btn shrink-0" type="button" aria-expanded={adding} onClick={() => { setAdding(v => !v); setAddErr(''); setFound(null); setPicked('') }}>
          {adding ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}{adding ? 'Close' : 'Add a page'}
        </button>
      </div>
      {pagesError && <p className="k-ps m-0 -mt-2" role="status">{pagesError}</p>}

      {adding && (
        <Panel title="Add a page" sub="Pick a collection that is on the website. Nothing is saved until you press Save as a tab.">
          <div className="flex flex-col gap-4">
            <CollectionPicker value={picked} onChange={checkPicked} endpoint="/api/ad-links/collections" placeholder="Search collections by name" />
            {addBusy && <p className="k-ps m-0" role="status">Reading the collection from Shopify…</p>}
            {addErr && <p className="k-ps m-0" role="alert">{addErr}</p>}
            {found && (
              <>
                <CheckResult check={found} />
                <div className="flex flex-wrap items-center gap-3">
                  <button className="k-btn k-btn--y" type="button" disabled={addBusy || found.categories === 0} onClick={savePicked}>{addBusy ? 'Saving…' : `Save as a tab`}</button>
                  {found.categories === 0 && <span className="k-ps">Nothing to link to yet: no product has a code and a Women or Men tag.</span>}
                </div>
              </>
            )}
          </div>
        </Panel>
      )}

      {error && (
        <Panel title="The page did not load">
          <div className="flex flex-wrap items-center gap-3" role="alert">
            <p className="k-ps m-0 flex-1">{error}</p>
            <button className="k-btn" type="button" disabled={refreshing} onClick={() => load(pageId, true)}>Try again</button>
          </div>
        </Panel>
      )}
      {group && (
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          <div className="min-w-0 sm:col-span-2 lg:col-span-1">
            <PickList plain label="Page" placeholder={group.id === 'shop-all' ? 'Pick a Shop All page' : 'Pick a category page'} options={pageOptions(group)} value={choosing ? '' : pageId} onPick={o => switchPage(o.id)} />
          </div>
          {picks}
        </div>
      )}
      {!categories && !error && !choosing && (
        <div className="grid gap-4 sm:gap-6" role="status" aria-label="Loading products">
          {!group && <div className="grid gap-3 sm:grid-cols-2 sm:gap-4"><Skeleton height="60px" borderRadius="14px" /><Skeleton height="60px" borderRadius="14px" /></div>}
          <Skeleton height="180px" borderRadius="22px" />
        </div>
      )}

      {categories && <>
        {saved && (
          <div className="-mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="k-ps">{pageObj.title} is a tab you added.</span>
            <button className="k-btn" type="button" onClick={() => { setRemoveErr(''); setRemoving(true) }}>Remove this tab</button>
          </div>
        )}
        {!group && <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">{picks}</div>}

        <Panel title="Link">
          {!link ? <p className="k-ps m-0">Pick a product code or a product name. Its link shows here.</p> : (
            <div className="flex min-w-0 gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- Shopify serves the exact size */}
              {photo && <img src={cdnImg(photo, 84, 2.5)} alt="" width={84} height={112} className="hidden h-28 w-[84px] shrink-0 rounded-[12px] object-cover sm:block" />}
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <p className="m-0 text-[15px] leading-snug" data-opens>{describeLink(opens, { gender: pick?.gender ?? 'women', category: category?.name, row: row?.title, colour: colour?.colour, page: group ? pageObj.title : undefined })}</p>
                <p className="m-0 rounded-[12px] border border-[var(--k-line-2)] bg-[var(--k-chip-bg)] px-3 py-2.5 text-[13px] leading-relaxed [font-family:var(--k-mono)] [overflow-wrap:anywhere]" data-link>{short}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:[&>.k-btn]:flex-1 max-sm:[&>.k-btn]:justify-center [&>.k-btn]:whitespace-nowrap">
                  <button className="k-btn k-btn--y" type="button" disabled={!now} onClick={copy}>{copied === url ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied === url ? 'Copied' : 'Copy link'}</button>
                  {now ? <a className="k-btn" href={url} target="_blank" rel="noreferrer">Open <ExternalLink size={13} aria-hidden="true" /></a> : <button className="k-btn" type="button" disabled>Open</button>}
                  {now?.state === 'missing' && !message && <button className="k-btn max-sm:!basis-full" type="button" disabled={making} onClick={make}>{making ? 'Making…' : 'Make short link'}</button>}
                  {now && <Status tone={STATE[now.state].tone}>{STATE[now.state].text}</Status>}
                  {now && <span className="k-ps">{!now.stats ? 'Visits could not be read.' : now.stats.visits ? `${num.format(now.stats.visits)} ${now.stats.visits === 1 ? 'visit' : 'visits'}, ${num.format(now.stats.addedToBag)} added to bag in 30 days${colour ? '' : ', all its links together'}` : 'No visits in the last 30 days.'}</span>}
                </div>
                <p className="k-ps m-0 empty:hidden" role="status">{message}</p>
              </div>
            </div>
          )}
        </Panel>

        {missing.length > 0 && (
          <Panel title="Not on this page">
            <p className="k-ps m-0 mb-3">{missing.length === 1 ? 'This product has' : `These ${missing.length} products have`} stock, but {pageObj.title} does not show {missing.length === 1 ? 'it' : 'them'}, so an ad cannot link to {missing.length === 1 ? 'it' : 'them'} here.</p>
            <ul className="m-0 grid list-none gap-x-6 gap-y-1 p-0 sm:grid-cols-2" data-missing>
              {missing.map(m => (
                <li key={`${m.code}|${m.why ?? ''}`} className="flex min-h-14 min-w-0 items-center gap-3 py-1">
                  <Swatch src={m.image} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-semibold leading-snug [overflow-wrap:anywhere]">{m.code && <IdChip>{m.code}</IdChip>}{m.title}</span>
                    <span className="block text-[12px] leading-snug text-[var(--k-mute)]">{colours(m.colours)} · {m.why ? `${m.why} · ` : ''}{num.format(m.stock)} in stock</span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </>}

      <Modal open={removing} onClose={() => setRemoving(false)} title={`Remove the ${pageObj.title} tab?`} width={440}>
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[14px] leading-relaxed">The tab goes off this page. Links already made keep working, because they live in Shopify. You can add the page again later.</p>
          {removeErr && <p className="k-ps m-0" role="alert">{removeErr}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button className="k-btn" type="button" onClick={() => setRemoving(false)} disabled={addBusy}>Cancel</button>
            <button className="k-btn k-btn--k" type="button" onClick={removeTab} disabled={addBusy}>{addBusy ? 'Removing…' : 'Remove'}</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
