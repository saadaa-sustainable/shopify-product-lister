// Local activity echo — an in-memory, module-level feed of the current user's
// own image mutations, so the Activity tab shows them instantly instead of
// waiting for the Google Sheet round-trip. No persistence, no deps: events
// live for the browser session and are deduped against server copies once
// the sheet-backed fetch returns them.

export interface LocalActivityEvent {
  ts: string
  user: string
  action: 'added' | 'deleted' | 'renamed' | 'reordered'
  productHandle: string
  productTitle?: string
  details: string
  count?: number
  imageUrl?: string
  fromPos?: number
  toPos?: number
  /** Marks the event as a local echo (rendered with a "you" badge). */
  local: true
}

const MAX_EVENTS = 50

let events: LocalActivityEvent[] = []
const listeners = new Set<() => void>()

/** Current snapshot, newest-first. Stable reference until the next emit. */
export function getLocalActivity(): LocalActivityEvent[] {
  return events
}

/** Subscribe to feed changes. Returns an unsubscribe function. */
export function subscribeActivity(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Prepend a local event (newest-first) and notify subscribers. */
export function emitActivity(event: Omit<LocalActivityEvent, 'ts' | 'user' | 'local'>): void {
  events = [{ ...event, ts: new Date().toISOString(), user: 'You', local: true as const }, ...events].slice(0, MAX_EVENTS)
  for (const listener of listeners) listener()
}
