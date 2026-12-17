import { loadCredentials } from '@/lib/change-log'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { fetchDiscontinueRows, fetchFamilyProducts } from '@/lib/product-master-data'
import {
  PRODUCTION_SHEET_ID, PRODUCTION_SHEET_TAB, discontinueByCode, familyProducts, fetchDiscontinuedIds, matchSheet,
  parseDiscontinueSheet, planDiscontinue, scopeProducts, sheetExtras, sheetTargets, taggedAmong, within,
  type CodeState, type DiscontinueAction, type DiscontinuePlan, type DiscontinueScope, type FamilyProduct, type SheetMatch, type SheetRow,
} from '@/lib/discontinue'

/** Server-side reads behind the Discontinue control. Nothing here writes. */

/** Style code → discontinued colours, for the Master Hub board. */
export async function loadDiscontinueState(): Promise<Record<string, CodeState>> {
  const [products, tagged] = await Promise.all([fetchFamilyProducts(), fetchDiscontinuedIds(clientFromEnv())])
  return discontinueByCode(products, tagged)
}

/** The finalised list: FY26-27 Production Sheet, tab DISCONTINUE (read-only, the Lister's service account). */
export async function readDiscontinueSheet(): Promise<SheetRow[]> {
  const creds = await loadCredentials()
  if (!creds) throw new Error('Google Sheets access is not configured, so the Production Sheet cannot be read')
  const { google } = await import('googleapis')
  const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] })
  const res = await google.sheets({ version: 'v4', auth }).spreadsheets.values.get({
    spreadsheetId: PRODUCTION_SHEET_ID, range: `${PRODUCTION_SHEET_TAB}!A1:L2000`,
  })
  return parseDiscontinueSheet((res.data.values ?? []) as unknown[][])
}

/** A read that has not answered in this long is treated as stalled. */
const READ_MS = 25_000

export interface SheetReport {
  matches: SheetMatch[]
  /** Product Discontinue codes with Shopify colours the sheet does not list (left untouched by the bulk apply). */
  extras: Record<string, { id: string; title: string; status: string | null }[]>
}

export interface Resolved {
  /** Every colour product of the style codes this run touches — the board state is recomputed over these. */
  families: FamilyProduct[]
  plan: DiscontinuePlan
  sheet?: SheetReport
}

/**
 * Request → the exact plan, from a fresh warehouse read and tags read by id.
 * Used for the preview and again for the write, so the two cannot disagree.
 */
export async function resolveDiscontinue(
  client: ShopifyClient, action: DiscontinueAction, scope: DiscontinueScope | { level: 'sheet' },
  /** Called with the name and milliseconds of each step, for the route's timing line. */
  mark: (step: string, ms: number) => void = () => {},
): Promise<Resolved> {
  const timed = async <T>(step: string, ms: number, work: Promise<T>): Promise<T> => {
    const t = Date.now()
    try { return await within(step, ms, work) } finally { mark(step, Date.now() - t) }
  }
  if (scope.level !== 'sheet') {
    const families = familyProducts(await timed('The product warehouse', READ_MS, fetchDiscontinueRows(scope.code.trim().toUpperCase())))
    const targets = scopeProducts(families, scope)
    return { families, plan: planDiscontinue(action, targets, await timed('Shopify (reading tags)', READ_MS, taggedAmong(client, targets.map(p => p.id)))) }
  }
  const [rows, all] = await Promise.all([
    timed('The Production Sheet', READ_MS, readDiscontinueSheet()),
    timed('The product warehouse', READ_MS, fetchDiscontinueRows()).then(familyProducts),
  ])
  const listed = new Set(rows.map(r => r.variantCode))
  const candidates = all.filter(p => p.colorSkus.some(s => listed.has(s)))
  const tagged = await timed('Shopify (reading tags)', READ_MS, taggedAmong(client, candidates.map(p => p.id)))
  const matches = matchSheet(rows, all, tagged)
  const plan = planDiscontinue('discontinue', sheetTargets(matches, all), tagged)
  const codes = new Set(plan.products.map(p => p.code))
  const extras = Object.fromEntries(Object.entries(sheetExtras(matches, all))
    .map(([code, list]) => [code, list.map(p => ({ id: p.id, title: p.title, status: p.status }))]))
  return { families: all.filter(p => codes.has(p.code)), plan, sheet: { matches, extras } }
}
