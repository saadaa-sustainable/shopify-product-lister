'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { motion } from 'framer-motion'
import { Badge, Button, EmptyState, Skeleton } from '@/components/ui'
import { listRow, stagger } from '@/lib/motion'
import { Upload, Trash2, Pencil, ArrowUpDown, MoveRight, RefreshCw, History } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { getLocalActivity, subscribeActivity, type LocalActivityEvent } from './activity-feed'

type ActivityAction = 'added' | 'deleted' | 'renamed' | 'reordered'

interface ActivityEvent {
  ts: string
  user: string
  action: ActivityAction
  productHandle: string
  productTitle?: string
  details: string
  count?: number
  imageUrl?: string
  fromPos?: number
  toPos?: number
  /** True for the instant local echo of the current user's own actions. */
  local?: boolean
}

interface DayGroup {
  key: string
  label: string
  events: ActivityEvent[]
}

const ACTION_CONFIG: Record<ActivityAction, { icon: LucideIcon; verb: string; bg: string; fg: string }> = {
  added:     { icon: Upload,      verb: 'added',     bg: 'var(--success-bg)', fg: 'var(--success-text)' },
  deleted:   { icon: Trash2,      verb: 'deleted',   bg: 'var(--error-bg)',   fg: 'var(--error-text)' },
  renamed:   { icon: Pencil,      verb: 'renamed',   bg: 'var(--info-bg)',    fg: 'var(--info-text)' },
  reordered: { icon: ArrowUpDown, verb: 'reordered', bg: 'var(--bg-muted)',   fg: 'var(--text-secondary)' },
}

/** "2h ago" style relative time; falls back to HH:MM for anything older than a day. */
function formatTime(iso: string, now: number): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return '—'
  const diff = now - t
  if (diff >= 0) {
    if (diff < 60_000) return 'just now'
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`
  }
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Group events (already newest-first) into Today / Yesterday / date buckets, order preserved. */
function groupByDay(events: ActivityEvent[]): DayGroup[] {
  const groups: DayGroup[] = []
  const byKey = new Map<string, DayGroup>()
  const now = new Date()
  const todayKey = now.toDateString()
  const yesterdayKey = new Date(now.getTime() - 86_400_000).toDateString()

  for (const ev of events) {
    const d = new Date(ev.ts)
    const valid = !Number.isNaN(d.getTime())
    const key = valid ? d.toDateString() : 'unknown'
    let group = byKey.get(key)
    if (!group) {
      const label = !valid
        ? 'Earlier'
        : key === todayKey
          ? 'Today'
          : key === yesterdayKey
            ? 'Yesterday'
            : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
      group = { key, label, events: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.events.push(ev)
  }
  return groups
}

/**
 * Merge instant local echoes with the sheet-backed events. A local echo is
 * dropped once a server row with the same action + product + details lands
 * within ~2 minutes of it (naive dedupe — good enough for a single user's
 * own actions). Result stays newest-first.
 */
function mergeEvents(local: LocalActivityEvent[], server: ActivityEvent[]): ActivityEvent[] {
  const WINDOW_MS = 2 * 60_000
  const pending = local.filter(le => {
    const t = new Date(le.ts).getTime()
    return !server.some(se =>
      se.action === le.action &&
      se.productHandle === le.productHandle &&
      se.details === le.details &&
      Math.abs(new Date(se.ts).getTime() - t) < WINDOW_MS
    )
  })
  if (!pending.length) return server
  return [...pending, ...server].sort((a, b) => b.ts.localeCompare(a.ts))
}

function LoadingRows() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton width="2.5rem" height="2.5rem" borderRadius="0.75rem" className="flex-shrink-0" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Skeleton width="55%" height="0.875rem" />
            <Skeleton width="35%" height="0.75rem" />
          </div>
          <Skeleton width="3rem" height="0.75rem" className="flex-shrink-0" />
        </div>
      ))}
    </div>
  )
}

/** 40px thumbnail of the affected image; hides itself if the src 404s (e.g. deleted images). */
function EventThumb({ url, hidden, onError }: { url: string; hidden: boolean; onError: () => void }) {
  if (hidden) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      width={40}
      height={40}
      loading="lazy"
      decoding="async"
      onError={onError}
      className="flex-shrink-0 w-10 h-10 rounded-lg object-cover border border-[var(--border-soft)] bg-[var(--bg-muted)]"
    />
  )
}

/** "#2 → #4" position change for reorder rows (text fallback when the image can't render). */
function PositionChange({ from, to }: { from: number; to: number }) {
  const chip = 'inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums'
  return (
    <span className="mt-1 inline-flex items-center gap-1.5" aria-label={`Moved from position ${from} to position ${to}`}>
      <span className={chip} style={{ background: 'var(--bg-muted)', color: 'var(--text-secondary)' }}>#{from}</span>
      <MoveRight className="w-3.5 h-3.5" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
      <span className={chip} style={{ background: 'var(--bg-muted)', color: 'var(--text-primary)' }}>#{to}</span>
    </span>
  )
}

/**
 * BEFORE → AFTER visual for reorders: the moved image at its old position
 * (dimmed) and at its new position, each with a position label underneath.
 */
function ReorderVisual({ url, from, to, onError }: { url: string; from: number; to: number; onError: () => void }) {
  const thumb = 'w-10 h-10 rounded-lg object-cover border border-[var(--border-soft)] bg-[var(--bg-muted)]'
  const label = 'font-mono text-[10px] font-semibold tabular-nums leading-none'
  return (
    <span
      className="flex-shrink-0 inline-flex items-center gap-1.5"
      role="img"
      aria-label={`Image moved from position ${from} to position ${to}`}
    >
      <span className="flex flex-col items-center gap-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" width={40} height={40} loading="lazy" decoding="async" onError={onError} className={`${thumb} opacity-55`} />
        <span className={label} style={{ color: 'var(--text-tertiary)' }}>#{from}</span>
      </span>
      <MoveRight className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />
      <span className="flex flex-col items-center gap-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" width={40} height={40} loading="lazy" decoding="async" className={thumb} />
        <span className={label} style={{ color: 'var(--text-primary)' }}>#{to}</span>
      </span>
    </span>
  )
}

function ActivityRow({ ev, now }: { ev: ActivityEvent; now: number }) {
  const [thumbBroken, setThumbBroken] = useState(false)
  const cfg = ACTION_CONFIG[ev.action] ?? ACTION_CONFIG.reordered
  const Icon = cfg.icon
  const countLabel =
    typeof ev.count === 'number'
      ? `${ev.count} image${ev.count === 1 ? '' : 's'}`
      : 'images'
  const hasPositions = typeof ev.fromPos === 'number' && typeof ev.toPos === 'number'
  // Reorders with a known image + positions render the full BEFORE → AFTER visual.
  const showReorderVisual = ev.action === 'reordered' && !!ev.imageUrl && !thumbBroken && hasPositions

  return (
    <motion.li variants={listRow} className="flex items-start gap-3 py-2.5">
      {/* Action chip */}
      <span
        className="flex-shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-xl"
        style={{ background: cfg.bg, color: cfg.fg }}
        aria-hidden="true"
      >
        <Icon className="w-4 h-4" />
      </span>

      {/* Affected image: before → after pair for reorders, single thumbnail otherwise */}
      {showReorderVisual ? (
        <ReorderVisual
          url={ev.imageUrl as string}
          from={ev.fromPos as number}
          to={ev.toPos as number}
          onError={() => setThumbBroken(true)}
        />
      ) : ev.imageUrl ? (
        <EventThumb url={ev.imageUrl} hidden={thumbBroken} onError={() => setThumbBroken(true)} />
      ) : null}

      {/* Event copy */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold leading-5" style={{ color: 'var(--text-primary)' }}>
          {ev.user} {cfg.verb} {countLabel}
          {ev.local && <Badge tone="info" className="ml-1.5 align-middle">you</Badge>}
        </p>
        <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
          {ev.productTitle || ev.productHandle}
        </p>
        {hasPositions && !showReorderVisual ? (
          <PositionChange from={ev.fromPos as number} to={ev.toPos as number} />
        ) : !showReorderVisual && ev.details ? (
          <p className="text-xs truncate" style={{ color: 'var(--text-tertiary)' }} title={ev.details}>
            {ev.details}
          </p>
        ) : null}
      </div>

      {/* Relative time */}
      <time
        dateTime={ev.ts}
        className="flex-shrink-0 text-xs font-mono tabular-nums whitespace-nowrap pt-0.5 text-right"
        style={{ color: 'var(--text-tertiary)' }}
      >
        {formatTime(ev.ts, now)}
      </time>
    </motion.li>
  )
}

const EMPTY_LOCAL: LocalActivityEvent[] = []

export default function ActivityTimeline() {
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)
  // Instant local echo of the current user's own actions — no Sheet round-trip.
  const localEvents = useSyncExternalStore(subscribeActivity, getLocalActivity, () => EMPTY_LOCAL)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const res = await fetch('/api/shopify/image-activity')
        if (!res.ok) throw new Error('Failed to load activity')
        const data = await res.json()
        const list: ActivityEvent[] = Array.isArray(data?.events)
          ? data.events.filter((e: ActivityEvent) => e && typeof e.ts === 'string').slice(0, 200)
          : []
        if (!cancelled) setEvents(list)
      } catch {
        if (!cancelled) setEvents([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [refreshKey])

  const now = Date.now()
  const merged = mergeEvents(localEvents, events)
  const groups = groupByDay(merged)

  return (
    <section aria-label="Image activity timeline" className="glass-card p-4 sm:p-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Image activity
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
            Who added, deleted, renamed, or reordered product images
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="w-11 min-w-[44px] px-0 flex-shrink-0"
          aria-label="Refresh activity"
          title="Refresh"
          disabled={loading}
          onClick={() => setRefreshKey(k => k + 1)}
          icon={<RefreshCw className={`w-4 h-4${loading ? ' spin' : ''}`} aria-hidden="true" />}
        />
      </div>

      {loading && merged.length === 0 ? (
        <LoadingRows />
      ) : merged.length === 0 ? (
        <EmptyState
          icon={<History className="w-6 h-6" style={{ color: 'var(--text-tertiary)' }} aria-hidden="true" />}
          title="No image activity yet"
          hint="Actions will appear here once the team uploads, deletes, or reorders images"
        />
      ) : (
        <motion.div
          key={refreshKey}
          variants={stagger.container}
          initial="hidden"
          animate="visible"
          className="space-y-4"
        >
          {groups.map(group => (
            <div key={group.key}>
              <h3
                className="text-xs font-semibold uppercase tracking-wide py-1.5"
                style={{ color: 'var(--text-tertiary)' }}
              >
                {group.label}
              </h3>
              <ul className="divide-y divide-[var(--border-soft)]">
                {group.events.map((ev, i) => (
                  <ActivityRow key={`${ev.ts}-${i}`} ev={ev} now={now} />
                ))}
              </ul>
            </div>
          ))}
        </motion.div>
      )}
    </section>
  )
}
