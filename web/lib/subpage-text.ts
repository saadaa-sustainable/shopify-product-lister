import type { LastRun } from '@/lib/subpage-snapshots'

/** Small text helpers for the Shop All sub-pages screen, shared by the page and its tests. Kept
 *  apart from lib/subpage-snapshots.ts so client code does not pull in the server build code. */

/** "Shop All Kurtas" → "Kurtas" */
export const shortTitle = (title: string) => title.replace(/^shop all\s+/i, '')

/** "Dresses" → "Dress", "Kurtas" → "Kurta", "T-Shirts" → "T-Shirt": words ending in "sses" drop
 *  "es", anything else drops one trailing "s" — except a word already ending in "ss" ("Dress"). */
export const singular = (word: string) =>
  /sses$/i.test(word) ? word.slice(0, -2) : /ss$/i.test(word) ? word : word.replace(/s$/i, '')

/** vercel.json: the Lister nightly job runs "30 20 * * *" — 20:30 UTC = 2:00 AM IST. */
export const CRON_UTC = { h: 20, m: 30 }
export const NEXT_SYNC = '2:00 AM'
export const SCHEDULE = 'Every night at 2:00 AM IST'

/** The next nightly run after `now`. */
export function nextRun(now: Date): Date {
  const next = new Date(now)
  next.setUTCHours(CRON_UTC.h, CRON_UTC.m, 0, 0)
  if (next <= now) next.setUTCDate(next.getUTCDate() + 1)
  return next
}

/** "5h 12m" / "48m" until `then`. */
export function untilText(now: Date, then: Date): string {
  const mins = Math.max(0, Math.ceil((then.getTime() - now.getTime()) / 60000))
  const h = Math.floor(mins / 60), m = mins % 60
  return h ? `${h}h ${m}m` : `${m}m`
}

/** "Today, 3:38 PM" / "Yesterday, 2:00 AM" / "1 Oct, 2:00 AM", in IST. */
export function whenIST(iso: string, now = new Date()): string {
  const day = (d: Date) => d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })
  const d = new Date(iso)
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase()
  const label = day(d) === day(now) ? 'Today'
    : day(d) === day(new Date(now.getTime() - 864e5)) ? 'Yesterday'
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
  return `${label}, ${time}`
}

/** "18 min ago" / "3 h ago" / "2 days ago". */
export function agoText(iso: string, now = new Date()): string {
  const m = (now.getTime() - new Date(iso).getTime()) / 60000
  if (m < 60) return `${Math.max(1, Math.round(m))} min ago`
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`
  return `${Math.round(m / 1440)} days ago`
}

const FRESH_MS = 26 * 3600 * 1000
export type RunTone = 'ok' | 'warn' | 'bad' | 'idle'

/** The Nightly job dot. Green: under 26 h old and clean. Amber: older, or a page was refused.
 *  Red: the run or a page failed. Grey: never run. */
export function runTone(run: LastRun | null, now: number): RunTone {
  if (!run) return 'idle'
  if (run.error || run.pages.some(p => p.status === 'failed')) return 'bad'
  if (now - new Date(run.ts).getTime() > FRESH_MS || run.pages.some(p => p.status === 'refused')) return 'warn'
  return 'ok'
}
