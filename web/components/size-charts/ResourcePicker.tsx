'use client'

import { useEffect, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Checkbox'
import { Spinner } from '@/components/ui/Spinner'
import { Search } from 'lucide-react'

interface Option { value: string; label: string; image?: string | null; detail?: string | null }

/** Pick collections or products from a searchable list with their images, the way Shopify's own
 *  resource picker does — a handle typed from memory is the thing nobody gets right.
 *
 *  Selecting several is the normal case (a chart covers three collections), so the caller receives
 *  every handle chosen and decides what to do with the extras.
 */
export function ResourcePicker({ kind, open, onClose, onSelect, selected = [] }: {
  kind: 'collection' | 'product'
  open: boolean
  onClose: () => void
  onSelect: (values: string[]) => void
  selected?: string[]
}) {
  const [term, setTerm] = useState('')
  const [options, setOptions] = useState<Option[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set(selected))

  useEffect(() => { if (open) setPicked(new Set(selected)) }, [open])   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const run = async () => {
      setLoading(true); setError(null)
      try {
        const res = await fetch('/api/shopify/size-charts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'suggest', id: 'suggest', kind, q: term }),
        })
        const j = await res.json()
        if (cancelled) return
        if (!res.ok) { setError(j.error || 'Could not load'); setOptions([]); return }
        setOptions(j.options ?? [])
      } catch (e) {
        if (!cancelled) { setError(e instanceof Error ? e.message : 'Could not load'); setOptions([]) }
      } finally { if (!cancelled) setLoading(false) }
    }
    const t = setTimeout(run, 250)
    return () => { cancelled = true; clearTimeout(t) }
  }, [open, kind, term])

  const toggle = (v: string) => setPicked(p => {
    const n = new Set(p); n.has(v) ? n.delete(v) : n.add(v); return n
  })

  const noun = kind === 'collection' ? 'collections' : 'products'

  return (
    <Modal open={open} onClose={onClose} title={`Select ${noun}`} width={620}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" />
        <input value={term} onChange={e => setTerm(e.target.value)} autoFocus
          placeholder={`Filter ${noun} by name`}
          className="w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none" />
      </div>

      <div className="mt-3 flex items-center justify-between text-[12.5px] text-[var(--text-mid)]">
        <span>{options ? `Showing ${options.length} ${noun}` : 'Loading…'}</span>
        {picked.size > 0 && <span className="font-semibold text-[var(--text-primary)]">{picked.size} selected</span>}
      </div>

      <div className="mt-2 max-h-[52vh] space-y-1 overflow-y-auto">
        {loading && <div className="flex justify-center py-8"><Spinner /></div>}
        {error && <p className="px-1 py-4 text-sm text-[var(--error-text)]">{error}</p>}
        {!loading && options && !options.length && (
          <p className="px-1 py-8 text-center text-sm text-[var(--text-tertiary)]">No match found</p>
        )}
        {!loading && options?.map(o => (
          <label key={o.value}
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--border-soft)] p-2 transition-colors hover:bg-[var(--bg-page-alt)]">
            <Checkbox aria-label={`Select ${o.label}`} checked={picked.has(o.value)} onChange={() => toggle(o.value)} />
            {o.image
              ? <img src={o.image} alt="" className="h-11 w-11 shrink-0 rounded object-cover" />
              : <div className="h-11 w-11 shrink-0 rounded bg-[var(--bg-muted)]" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-[var(--text-primary)]">{o.label}</span>
              <span className="block truncate text-[11px] text-[var(--text-tertiary)]">
                {o.value}{o.detail ? ` · ${o.detail}` : ''}
              </span>
            </span>
          </label>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button size="sm" disabled={!picked.size} onClick={() => { onSelect([...picked]); onClose() }}>
          Select{picked.size > 1 ? ` ${picked.size}` : ''}
        </Button>
      </div>
    </Modal>
  )
}
