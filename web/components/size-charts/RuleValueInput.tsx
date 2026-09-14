'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Spinner } from '@/components/ui/Spinner'
import type { RuleKind } from '@/lib/size-charts'

interface Option { value: string; label: string }

/** Values that exist in the shop, so a condition is never a guess at a tag's exact spelling.
 *
 *  Tags, types and vendors are a fixed list Shopify can hand over whole, so they are fetched once
 *  and filtered here. Collections and products are far too many for that, so each keystroke is
 *  searched server-side, debounced. The rule stores a handle for those two but shows the title,
 *  because a handle is not what anyone recognises.
 */
const LOCAL_KINDS: RuleKind[] = ['tag', 'type', 'vendor']
const REMOTE_KINDS: RuleKind[] = ['collection', 'product']

export function RuleValueInput({ kind, value, placeholder, className, onChange }: {
  kind: RuleKind
  value: string
  placeholder?: string
  className?: string
  onChange: (v: string) => void
}) {
  const [options, setOptions] = useState<Option[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [openList, setOpenList] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)

  const supported = LOCAL_KINDS.includes(kind) || REMOTE_KINDS.includes(kind)
  const remote = REMOTE_KINDS.includes(kind)

  // Refetch when the kind changes; for the remote kinds, also as the term changes.
  useEffect(() => {
    if (!supported) { setOptions(null); return }
    let cancelled = false
    const run = async () => {
      setLoading(true); setError(null)
      try {
        const res = await fetch('/api/shopify/size-charts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'suggest', id: 'suggest', kind, q: remote ? value : '' }),
        })
        const j = await res.json()
        if (cancelled) return
        if (!res.ok) { setError(j.error || 'Could not load values'); setOptions([]); return }
        setOptions(j.options ?? [])
      } catch (e) {
        if (!cancelled) { setError(e instanceof Error ? e.message : 'Could not load values'); setOptions([]) }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    const t = setTimeout(run, remote ? 250 : 0)
    return () => { cancelled = true; clearTimeout(t) }
  }, [kind, supported, remote, remote ? value : ''])

  useEffect(() => {
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpenList(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])

  // The remote kinds are already filtered by the server; filtering again would fight the search.
  // Rank the local ones so the value typed comes first: an exact hit, then a prefix, then anywhere.
  // Without this, typing SDAS put "pick any 3 sdask" above SDAS itself.
  const shown = useMemo(() => {
    if (!options) return []
    if (remote) return options.slice(0, 50)
    const term = value.trim().toLowerCase()
    if (!term) return options.slice(0, 50)
    const rank = (o: Option) => {
      const v = o.value.toLowerCase()
      if (v === term) return 0
      if (v.startsWith(term)) return 1
      return 2
    }
    return options
      .filter(o => o.label.toLowerCase().includes(term) || o.value.toLowerCase().includes(term))
      .sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label))
      .slice(0, 50)
  }, [options, value, remote])

  const exact = !!options?.some(o => o.value.trim().toLowerCase() === value.trim().toLowerCase())
  const current = options?.find(o => o.value === value)

  return (
    <div ref={box} className="relative min-w-0 flex-1">
      <input
        aria-label={`Condition value`}
        value={value}
        onChange={e => { onChange(e.target.value); setOpenList(true) }}
        onFocus={() => setOpenList(true)}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
      />
      {supported && value.trim() && !loading && !openList && (
        exact
          ? <p className="mt-1 text-[11px] text-[var(--success-text)]">
              Matches {current && current.label !== current.value ? `“${current.label}”` : 'an existing value'}
            </p>
          : <p className="mt-1 text-[11px] text-[var(--warning-text)]">No match found — nothing in the shop uses this exact value</p>
      )}
      {error && <p className="mt-1 text-[11px] text-[var(--error-text)]">{error}</p>}

      {supported && openList && (
        {/* Wider than the field it hangs from: the field can be squeezed to 90px in a narrow
            column, and a collection title needs room to be read. */}
        <div className="absolute left-0 top-full z-30 mt-1 max-h-64 w-max min-w-[17rem] max-w-[min(90vw,26rem)] overflow-y-auto rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] py-1 shadow-[var(--shadow-md)]">
          {loading && <div className="flex items-center gap-2 px-3 py-2 text-[12px] text-[var(--text-mid)]"><Spinner /> Loading…</div>}
          {!loading && !shown.length && (
            <p className="px-3 py-2 text-[12px] text-[var(--text-mid)]">No match found</p>
          )}
          {!loading && shown.map(o => (
            <button key={o.value} type="button"
              onClick={() => { onChange(o.value); setOpenList(false) }}
              className="block w-full px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--brand-tint)]">
              {o.label}
              {o.label !== o.value && <span className="ml-2 text-[11px] text-[var(--text-tertiary)]">{o.value}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
