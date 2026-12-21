import { loadCredentials } from '@/lib/change-log'
import { clientFromEnv, type ShopifyClient } from '@/lib/shopify-client'
import { fetchDiscontinueRows, fetchFamilyProducts } from '@/lib/product-master-data'
import {
  PRODUCTION_SHEET_ID, PRODUCTION_SHEET_TAB, discontinueByCode, discontinueStatus, familyProducts, fetchDiscontinuedIds,
  parseDiscontinueSheet, planDiscontinue, planSheetSync, productFacts, scopeProducts, sheetExtras, stepTimer, syncStop, taggedAmong,
  type CodeState, type DiscontinueAction, type DiscontinuePlan, type DiscontinueScope, type FamilyProduct, type SheetMatch, type SheetRow, type SheetSync,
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
  /** Product Discontinue codes with Shopify colours the sheet does not list (never tagged by the sheet). */
  extras: Record<string, { id: string; title: string; status: string | null }[]>
  /** Tagged with no approved line behind them: the sync takes the tag off. */
  untag: { id: string; code: string; colorSkus: string[]; title: string; status: string | null; why: SheetSync['untag'][number]['why'] }[]
  /** Bundles and A/B copies: reported, never written. */
  excluded: SheetSync['excluded']
  /** Approved lines with no Shopify product. */
  notFound: SheetRow[]
  lines: { total: number; approved: number }
  /** Why this run may write nothing (lib/discontinue syncStop), or null. */
  stop: string | null
}

export interface Resolved {
  /** Every colour product of the style codes this run touches — the board state is recomputed over these. */
  families: FamilyProduct[]
  plan: DiscontinuePlan
  /** Sheet level only: the tags the same run takes off. */
  revert?: DiscontinuePlan
  sheet?: SheetReport
}

/**
 * Request → the exact plan, from a fresh warehouse read and tags read by id.
 * Sheet level answers with two plans: `plan` adds the tag, `revert` takes it off.
 * Used for the preview and again for the write, so the two cannot disagree.
 */
export async function resolveDiscontinue(
  client: ShopifyClient, action: DiscontinueAction, scope: DiscontinueScope | { level: 'sheet' },
  /** Called with the name and milliseconds of each step, for the route's timing line. */
  mark: (step: string, ms: number) => void = () => {},
): Promise<Resolved> {
  const timed = stepTimer(mark)
  if (scope.level !== 'sheet') {
    const families = familyProducts(await timed('The product warehouse', READ_MS, fetchDiscontinueRows(scope.code.trim().toUpperCase())))
    const targets = scopeProducts(families, scope)
    return { families, plan: planDiscontinue(action, targets, await timed('Shopify (reading tags)', READ_MS, taggedAmong(client, targets.map(p => p.id)))) }
  }
  // The sheet decides both ways (lib/discontinue planSheetSync): a failed or stalled read throws here, before anything is planned.
  const [rows, all, carriers] = await Promise.all([
    timed('The Production Sheet', READ_MS, readDiscontinueSheet()),
    timed('The product warehouse', READ_MS, fetchDiscontinueRows()).then(familyProducts),
    timed('Shopify (tagged products)', READ_MS, fetchDiscontinuedIds(client)),
  ])
  const listed = new Set(rows.map(r => r.variantCode))
  const onSheet = all.filter(p => p.colorSkus.some(s => listed.has(s))).map(p => p.id)
  // Read by id: exact tags for every product a line names and every product carrying the tag.
  const facts = await timed('Shopify (reading products)', READ_MS, productFacts(client, [...onSheet, ...carriers]))
  const sync = planSheetSync(rows, all, facts)
  const tagged = new Set([...facts.values()].filter(f => discontinueStatus(f.tags) === 'discontinued').map(f => f.id))
  const plan = planDiscontinue('discontinue', sync.tag, tagged)
  const revert = planDiscontinue('revert', sync.untag, tagged)
  const codes = new Set([...plan.products, ...revert.products].map(p => p.code))
  const extras = Object.fromEntries(Object.entries(sheetExtras(sync.matches, all))
    .map(([code, list]) => [code, list.map(p => ({ id: p.id, title: p.title, status: p.status }))]))
  return {
    families: all.filter(p => codes.has(p.code)), plan, revert,
    sheet: {
      matches: sync.matches, extras,
      untag: sync.untag.map(p => ({ id: p.id, code: p.code, colorSkus: p.colorSkus, title: p.title, status: p.status, why: p.why })),
      excluded: sync.excluded, notFound: sync.notFound,
      lines: { total: rows.length, approved: rows.filter(r => r.approved).length },
      stop: syncStop(rows, sync),
    },
  }
}
