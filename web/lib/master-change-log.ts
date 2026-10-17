// Every Lister action that changes saadaa.in also lands in the website team's "Master Change Log 2.0"
// sheet (owner, 7 Oct 2026), so the one log covers theme code AND Lister data changes. Row shape
// follows the shared spec ~/Documents/standards/MASTER-CHANGE-LOG.md (columns A–U); OKR-MGS reads
// columns N–U to suggest tasks for Websites Optimisations / Website Hypothesis.
import { MASTER_CHANGELOG_TAB, masterChangelogSheetId } from '@/lib/website-changelog'

/** Lister-only or not-yet-visible actions: they stay in the Lister's own change_log tab. */
const SKIP = /^(signed in|invite resent|member (invited|updated|removed)|upload row retried|product upload|image (uploaded|deleted)|images? (reordered|renamed)|bundle created|size chart \S+ (saved as draft|duplicated|unpublished)|sagun gift card|gift card program|launch orders tagged)/i

export function isSiteChange(action: string): boolean {
  return !SKIP.test(action.trim())
}

/** Action → spec type key (§3). */
export function typeOf(action: string): string {
  const a = action.toLowerCase()
  if (/home nav|prelaunch home|pre-launch home/.test(a)) return 'ui_home'
  if (/drawer menu|discover map|most loved|sub-page snapshots/.test(a)) return 'ui_collection'
  if (/size chart|pre-launch override|pdp categor/.test(a)) return 'ui_pdp'
  if (/bundle|offer|discount/.test(a)) return 'discounts'
  if (/countdown|launch|checklist/.test(a)) return 'new_page'
  return 'catalog'
}

/** Action → where on the site (column D) — never a person's name. */
export function pageOf(action: string): string {
  const a = action.toLowerCase()
  if (/home nav|prelaunch home/.test(a)) return 'Home page'
  if (/drawer menu/.test(a)) return 'Drawer menu (all pages)'
  if (/collection|metaobject/.test(a)) return 'Collection pages'
  if (/size chart/.test(a)) return 'Product pages (size chart)'
  if (/discover map|most loved|sub-page/.test(a)) return 'Shop All pages'
  if (/bundle/.test(a)) return 'Pick Any bundle pages'
  return 'Product pages + listings'
}

export const styleCodesOf = (text: string) => [...new Set(text.match(/\bS[DM][A-Z]{2,8}\b/g) ?? [])]

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
const state = (v: unknown) => (v == null ? '' : clip(typeof v === 'string' ? v : JSON.stringify(v), 400))

/** One A–U row for the sheet (pure — tested). */
export function masterRow(input: { at: Date; by: string; action: string; details: string; area?: string; before?: unknown; after?: unknown }): string[] {
  const ist = new Date(input.at.getTime() + 330 * 60_000)
  const day = ist.toISOString().slice(0, 10)
  const h = ist.getUTCHours()
  const time = `${h % 12 || 12}:${String(ist.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
  const details = input.details.replace(/\s+/g, ' ').trim()
  const codes = styleCodesOf(`${input.action} ${details}`)
  const title = clip(details ? `${input.action}: ${details}` : input.action, 90)
  return [
    day, day, time, pageOf(input.action), input.area ?? 'Product Lister',
    details ? `${input.action} — ${details}` : input.action,
    `Product Lister — ${input.action}`, input.by || 'Unknown', 'Live', 'Production',
    state(input.before) || 'Not recorded by the Lister', state(input.after) || clip(details, 400) || input.action, '',
    typeOf(input.action), title, clip(`${details || input.action} (via Product Lister, by ${input.by || 'unknown'})`, 500),
    '', codes.join(', '), 'Live', 'Product Lister', '',
  ]
}

/** Appends the row; never throws (a failed mirror must never fail a save). */
export async function appendMasterChange(creds: Record<string, unknown>, row: string[]): Promise<void> {
  try {
    const { google } = await import('googleapis')
    const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] })
    await google.sheets({ version: 'v4', auth }).spreadsheets.values.append({
      spreadsheetId: masterChangelogSheetId(),
      range: `'${MASTER_CHANGELOG_TAB}'!A:U`,
      // RAW: Lister text is never parsed as a formula (a detail starting with "=" stays text).
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [row] },
    })
  } catch (e) {
    console.error('[master-change-log]', e instanceof Error ? e.message : e)
  }
}
