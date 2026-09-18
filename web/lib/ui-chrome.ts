/**
 * Shared screen chrome.
 *
 * These class strings were written for the Size Charts screen and are what make
 * it read as one product rather than a set of pages. They live here so any other
 * screen uses the same rhythm instead of re-inventing card padding, field borders
 * and label sizes — which is exactly how a second screen starts looking foreign.
 *
 * Every colour here is a semantic token. Never inline a hex or a `var(--x, #fff)`
 * fallback: a token that does not exist silently resolves to the literal, which
 * looks fine in light mode and breaks in dark.
 */

/** Buttons on these screens run in rows of three to five. Below `sm` they drop to a 36px pill with a
 *  12px label so the row fits a 320px phone; from `sm` they return to the standard 44px control. */
export const TOOLBTN = 'min-h-[36px] gap-1.5 px-2.5 text-[12.5px] sm:min-h-[40px] sm:gap-2 sm:px-3 sm:text-[13px]'

export const FIELD = 'w-full rounded-lg border border-[var(--border-primary)] bg-[var(--bg-white)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] transition-shadow focus:border-[var(--brand-primary)] focus:shadow-[var(--shadow-glow)] focus:outline-none'

/** Card chrome. Every panel on the screen is one of these, so the rhythm is the same everywhere. */
export const CARD = 'rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-white)] shadow-[var(--shadow-xs)]'
export const CARD_HEAD = 'flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-soft)] px-4 py-3.5 sm:px-5'
export const CARD_BODY = 'px-4 py-4 sm:px-5 sm:py-5'
export const EYEBROW = 'text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-tertiary)]'
export const H_CARD = 'text-[15px] font-semibold leading-tight text-[var(--text-primary)]'
export const SUB = 'mt-0.5 text-[12.5px] text-[var(--text-secondary)]'

/** Status chip tones, mapped to the tokens that actually exist in globals.css. */
export const TONE = {
  neutral: 'border-[var(--border-soft)] bg-[var(--bg-page-alt)] text-[var(--text-secondary)]',
  success: 'border-[var(--success-bg)] bg-[var(--success-bg)] text-[var(--success-text)]',
  warning: 'border-[var(--warning-bg)] bg-[var(--warning-bg)] text-[var(--warning-text)]',
  error: 'border-[var(--error-bg)] bg-[var(--error-bg)] text-[var(--error-text)]',
} as const

export type Tone = keyof typeof TONE

export const CHIP = 'inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[11.5px] font-medium'
