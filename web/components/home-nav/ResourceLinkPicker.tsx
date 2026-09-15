'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, FileText, Layers, Link2, Newspaper, Scale, ShoppingBag, Tag, X } from 'lucide-react'
import { Spinner } from '@/components/ui/Spinner'
import { parseNavUrl } from '@/lib/nav-link'

/**
 * The link field from Shopify's own theme editor: pick a resource type, search it, choose an
 * entry. Typing a handle by hand was fine for the person who wrote the theme and useless for
 * everyone else, who has no way to know what `/pages/uniform` points at.
 */

type Resource = 'collection' | 'product' | 'page' | 'blog' | 'article' | 'policy'

const RESOURCES: { key: Resource; label: string; icon: typeof Layers }[] = [
  { key: 'collection', label: 'Collections', icon: Layers },
  { key: 'product', label: 'Products', icon: ShoppingBag },
  { key: 'page', label: 'Pages', icon: FileText },
  { key: 'blog', label: 'Blogs', icon: Newspaper },
  { key: 'article', label: 'Blog posts', icon: Newspaper },
  { key: 'policy', label: 'Policies', icon: Scale },
]

interface Hit { title: string; handle: string; url: string; detail?: string; image?: string | null }

/** Turns a stored url into something a person recognises, for the closed state. */
function describe(url: string): string {
  const t = parseNavUrl(url)
  if (!url.trim()) return ''
  if (t.kind === 'collection') return `Collection · ${t.handle}`
  if (t.kind === 'page') return `Page · ${t.handle}`
  if (/^shopify:\/\/products\//.test(url)) return `Product · ${url.split('/').pop()}`
  if (/\/blogs\//.test(url)) return `Blog · ${url.split('/').filter(Boolean).slice(-1)[0]}`
  if (/\/policies\//.test(url)) return `Policy · ${url.split('/').pop()}`
  return url
}

/** shopify:// urls are what theme blocks store; accordion links are plain paths. */
function toFormat(url: string, format: 'shopify' | 'path'): string {
  if (format === 'shopify') return url
  return url
    .replace(/^shopify:\/\/collections\//, '/collections/')
    .replace(/^shopify:\/\/products\//, '/products/')
    .replace(/^shopify:\/\/pages\//, '/pages/')
    .replace(/^shopify:\/\/blogs\//, '/blogs/')
}

export function ResourceLinkPicker({ value, onChange, format = 'shopify', disabled, placeholder = 'Paste a link or search' }: {
  value: string
  onChange: (url: string) => void
  format?: 'shopify' | 'path'
  disabled?: boolean
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [resource, setResource] = useState<Resource | null>(null)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [busy, setBusy] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const away = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) { setOpen(false); setResource(null) } }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])

  useEffect(() => {
    if (!resource) { setHits([]); return }
    let cancelled = false
    setBusy(true)
    const t = setTimeout(async () => {
      try {
        const res = await fetch('/api/shopify/home-nav', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'search-resources', resource, q }),
        })
        const json = await res.json()
        if (!cancelled) setHits(res.ok ? (json.hits ?? []) : [])
      } catch { if (!cancelled) setHits([]) } finally { if (!cancelled) setBusy(false) }
    }, 220)
    return () => { cancelled = true; clearTimeout(t) }
  }, [resource, q])

  const choose = (hit: Hit) => {
    onChange(toFormat(hit.url, format))
    setOpen(false); setResource(null); setQ('')
  }

  return (
    <div ref={root} className="relative">
      <div className="flex items-center gap-1.5 rounded-lg border px-2.5 py-2"
        style={{ borderColor: 'var(--border-primary)', background: disabled ? 'var(--bg-muted)' : 'var(--bg-white)' }}>
        <Link2 className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
        <input
          value={value}
          onChange={e => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          disabled={disabled}
          placeholder={placeholder}
          aria-label="Link"
          className="min-w-0 flex-1 bg-transparent font-mono text-xs outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
        {value && !disabled && (
          <button type="button" aria-label="Clear the link" title="Clear" onClick={() => onChange('')}
            className="rounded p-0.5" style={{ color: 'var(--text-tertiary)' }}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <button type="button" aria-label="Browse Shopify resources" title="Browse" disabled={disabled}
          onClick={() => setOpen(o => !o)} className="rounded p-0.5" style={{ color: 'var(--text-mid)' }}>
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {value && <p className="mt-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{describe(value)}</p>}

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-72 overflow-y-auto rounded-xl border py-1 shadow-[var(--shadow-md)]"
          style={{ borderColor: 'var(--border-primary)', background: 'var(--bg-white)' }}>
          {!resource ? (
            RESOURCES.map(r => {
              const Icon = r.icon
              return (
                <button key={r.key} type="button" onClick={() => { setResource(r.key); setQ('') }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-[var(--brand-tint)]"
                  style={{ color: 'var(--text-primary)' }}>
                  <Icon className="h-4 w-4" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" /> {r.label}
                </button>
              )
            })
          ) : (
            <>
              <div className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: 'var(--border-soft)' }}>
                <button type="button" onClick={() => setResource(null)} className="text-[11px] font-semibold" style={{ color: 'var(--text-link)' }}>
                  ← all
                </button>
                <input autoFocus value={q} onChange={e => setQ(e.target.value)}
                  placeholder={`Search ${RESOURCES.find(r => r.key === resource)?.label.toLowerCase()}…`}
                  aria-label="Search resources"
                  className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" style={{ color: 'var(--text-primary)' }} />
                {busy && <Spinner size={14} />}
              </div>
              {!busy && hits.length === 0 && (
                <p className="px-3 py-3 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>Nothing found.</p>
              )}
              {hits.map(h => (
                <button key={h.url} type="button" onClick={() => choose(h)}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-[var(--brand-tint)]">
                  {h.image
                    ? <img src={h.image} alt="" className="h-7 w-7 flex-shrink-0 rounded object-cover" />
                    : <Tag className="h-4 w-4 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]" style={{ color: 'var(--text-primary)' }}>{h.title}</span>
                    <span className="block truncate font-mono text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>{toFormat(h.url, format)}</span>
                  </span>
                  {h.detail && <span className="flex-shrink-0 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>{h.detail}</span>}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}
