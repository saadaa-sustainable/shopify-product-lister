'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronUp, ChevronDown, Save, RotateCcw, Search, Trash2, Info } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'

interface NavBlock {
  id: string
  kind: string
  title: string
  url?: string
  badge?: string
}

const KIND_LABEL: Record<string, string> = {
  category_parent: 'Accordion',
  category_sub: 'Dropdown',
  category_item: 'Link',
  category_direct_link: 'Direct link',
  secondary_link: 'Secondary',
  text_accordion: 'Text',
}

const KIND_TONE: Record<string, string> = {
  category_parent: 'bg-[#fdecec] text-[#b42318]',
  category_sub: 'bg-[#fff5db] text-[#8a6100]',
  category_item: 'bg-[var(--bg-muted)] text-[var(--text-mid)]',
  category_direct_link: 'bg-[var(--success-bg,#e8f5ee)] text-[var(--success-mid)]',
  secondary_link: 'bg-[#e8eefc] text-[#1f4bb8]',
  text_accordion: 'bg-[#eef7ee] text-[#2f6b34]',
}

// Indent links under their dropdown so the menu's real shape is visible.
const INDENT: Record<string, string> = {
  category_parent: '',
  category_sub: 'ml-3',
  category_item: 'ml-7',
}

export default function MobileNavPage() {
  const toast = useToast()
  const [blocks, setBlocks] = useState<NavBlock[] | null>(null)
  const [original, setOriginal] = useState<NavBlock[]>([])
  const [q, setQ] = useState('')
  const [saving, setSaving] = useState(false)

  const load = () => {
    setBlocks(null)
    fetch('/api/shopify/mobile-nav')
      .then(r => r.json())
      .then(j => {
        if (!j.blocks) throw new Error(j.error || 'Load failed')
        setBlocks(j.blocks); setOriginal(j.blocks)
      })
      .catch(e => toast.show(e instanceof Error ? e.message : 'Load failed', { tone: 'error' }))
  }
  useEffect(load, []) // eslint-disable-line react-hooks/exhaustive-deps

  const move = (i: number, dir: -1 | 1) => {
    setBlocks(bs => {
      if (!bs) return bs
      const j = i + dir
      if (j < 0 || j >= bs.length) return bs
      const next = [...bs]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  const patch = (id: string, field: 'title' | 'url' | 'badge', value: string) =>
    setBlocks(bs => bs ? bs.map(b => (b.id === id ? { ...b, [field]: value } : b)) : bs)

  const removed = useMemo(() => {
    if (!blocks) return []
    const ids = new Set(blocks.map(b => b.id))
    return original.filter(b => !ids.has(b.id)).map(b => b.id)
  }, [blocks, original])

  const dirty = useMemo(() => {
    if (!blocks) return false
    if (blocks.length !== original.length) return true
    return blocks.some((b, i) => {
      const o = original[i]
      return !o || o.id !== b.id || o.title !== b.title || (o.url ?? '') !== (b.url ?? '') || (o.badge ?? '') !== (b.badge ?? '')
    })
  }, [blocks, original])

  const save = async () => {
    if (!blocks) return
    setSaving(true)
    try {
      const edits: Record<string, { title: string; url?: string; badge?: string }> = {}
      blocks.forEach(b => {
        const o = original.find(x => x.id === b.id)
        if (!o) return
        if (o.title !== b.title || (o.url ?? '') !== (b.url ?? '') || (o.badge ?? '') !== (b.badge ?? '')) {
          edits[b.id] = { title: b.title, url: b.url, badge: b.badge }
        }
      })
      const res = await fetch('/api/shopify/mobile-nav', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: blocks.map(b => b.id), edits, remove: removed }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Save failed')
      setBlocks(json.blocks); setOriginal(json.blocks)
      toast.show('App nav saved to the live theme', { tone: 'success' })
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Save failed', { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  const needle = q.trim().toLowerCase()
  const visible = (b: NavBlock) => needle === '' || b.title.toLowerCase().includes(needle) || (b.url ?? '').toLowerCase().includes(needle)

  return (
    <div className="mx-auto max-w-[1480px] space-y-3 px-2 py-3 sm:px-4 sm:py-4 lg:px-6">
      <section className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-3 sm:p-4">
        <p className="mb-3 flex items-start gap-2 text-[12.5px] leading-snug text-[var(--text-mid)]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Order here is the order shoppers see in the mobile menu. Links sit under the dropdown above them, so keep each group together. Saving writes straight to the live theme.</span>
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-mid)]" aria-hidden="true" />
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Find a menu item…"
              className="w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] py-2 pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            />
          </label>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={load} disabled={saving}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset
            </Button>
            <Button onClick={save} disabled={!dirty || saving}>
              {saving ? <Spinner /> : <Save className="h-4 w-4" aria-hidden="true" />} Save{dirty ? ' changes' : 'd'}
            </Button>
          </div>
        </div>
      </section>

      {!blocks ? (
        <div className="flex justify-center py-14"><Spinner /></div>
      ) : (
        <section className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] p-2 sm:p-3">
          <ul className="divide-y divide-[var(--border-soft)]">
            {blocks.map((b, i) => (
              visible(b) && (
                <li key={b.id} className={`flex items-center gap-2 py-2 ${INDENT[b.kind] ?? ''}`}>
                  <div className="flex shrink-0 flex-col">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up"
                      className="rounded p-0.5 text-[var(--text-mid)] hover:bg-[var(--bg-muted)] disabled:opacity-30">
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === blocks.length - 1} aria-label="Move down"
                      className="rounded p-0.5 text-[var(--text-mid)] hover:bg-[var(--bg-muted)] disabled:opacity-30">
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${KIND_TONE[b.kind] ?? 'bg-[var(--bg-muted)]'}`}>
                    {KIND_LABEL[b.kind] ?? b.kind}
                  </span>

                  <input
                    value={b.title}
                    onChange={e => patch(b.id, 'title', e.target.value)}
                    className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-[13px] font-semibold hover:border-[var(--border-soft)] focus:border-[var(--border-primary)] focus-visible:outline-none"
                  />

                  {b.kind !== 'category_parent' && b.kind !== 'category_sub' && (
                    <input
                      value={b.url ?? ''}
                      onChange={e => patch(b.id, 'url', e.target.value)}
                      placeholder="/collections/…"
                      className="hidden w-56 rounded-md border border-transparent bg-transparent px-2 py-1 text-[11px] text-[var(--text-mid)] hover:border-[var(--border-soft)] focus:border-[var(--border-primary)] focus-visible:outline-none lg:block"
                    />
                  )}

                  {b.kind === 'category_item' && (
                    <input
                      value={b.badge ?? ''}
                      onChange={e => patch(b.id, 'badge', e.target.value)}
                      placeholder="badge"
                      className="hidden w-20 rounded-md border border-transparent bg-transparent px-2 py-1 text-[11px] hover:border-[var(--border-soft)] focus:border-[var(--border-primary)] focus-visible:outline-none sm:block"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => setBlocks(bs => bs ? bs.filter(x => x.id !== b.id) : bs)}
                    aria-label={`Remove ${b.title}`}
                    className="shrink-0 rounded p-1 text-[var(--text-mid)] hover:bg-[var(--bg-muted)] hover:text-[var(--danger,#b42318)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              )
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
