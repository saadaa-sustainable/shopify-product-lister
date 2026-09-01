import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { PRODUCT_LINKED_KINDS } from '@/lib/master-hub'

/**
 * The nomenclature masters, shared with the DAM (Workflow Optimizer) rather
 * than copied. Both apps read and write the same `public.product_taxonomy`
 * table, so a value added or retired in either one is immediately live in both.
 *
 * Mirrors the DAM's rules exactly:
 *  - a code is 2–4 letters/digits, stored upper-case
 *  - both add and deactivate REQUIRE a reason, stored with the actor
 *  - removal never deletes a row; is_active flips to false, and re-adding the
 *    same label reactivates it
 *  - product-linked kinds (sub_category / fabric / fit) are derived from
 *    Shopify tags, so a change re-scans the DAM's product warehouse through
 *    the same RPCs the DAM calls — otherwise the two hubs would disagree
 *    until the next sync.
 */

export const TAXONOMY_KINDS = [
  'master_category', 'sub_category', 'fabric', 'fit', 'core_theme', 'visual_format',
] as const
export type TaxonomyKind = (typeof TAXONOMY_KINDS)[number]

export const KIND_LABELS: Record<TaxonomyKind, string> = {
  master_category: 'Master Category',
  sub_category: 'Sub Category',
  fabric: 'Fabric',
  fit: 'Size Focused',
  core_theme: 'Core Theme',
  visual_format: 'Visual Format',
}

export interface TaxonomyRow {
  row_id: number
  kind: TaxonomyKind
  label: string
  code: string
  is_active: boolean
  added_by: string | null
  added_reason: string | null
  deactivated_by: string | null
  deactivated_reason: string | null
  deactivated_at: string | null
  updated_at: string | null
}

const TABLE = 'product_taxonomy'
const CODE_RE = /^[A-Z0-9]{2,4}$/
const MIN_REASON = 5

export class TaxonomyConfigError extends Error {}

/**
 * Service-role client. The table has RLS with a read policy for authenticated
 * users only, so writes must go through the service key — which means every
 * caller has to be gated in our own route handlers.
 */
export function taxonomyClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    // Name the missing one: a typo in a single variable and a deployment built
    // before the variables existed look identical otherwise.
    const missing = [
      url ? null : 'SUPABASE_URL',
      key ? null : 'SUPABASE_SERVICE_ROLE_KEY',
    ].filter(Boolean).join(' and ')
    throw new TaxonomyConfigError(
      `Master Hub is not configured — missing ${missing}. Set it on the DAM project, ` +
      'then redeploy: Vercel binds environment variables at deploy time, so a build made ' +
      'before the variable existed will never see it.',
    )
  }
  return createClient(url, key, { auth: { persistSession: false } })
}

export function isTaxonomyKind(v: string): v is TaxonomyKind {
  return (TAXONOMY_KINDS as readonly string[]).includes(v)
}

export async function listTaxonomy(): Promise<TaxonomyRow[]> {
  const { data, error } = await taxonomyClient()
    .from(TABLE)
    .select('*')
    .order('kind')
    .order('is_active', { ascending: false })
    .order('label')
  if (error) throw new Error(error.message)
  return (data ?? []) as TaxonomyRow[]
}

export interface TaxonomyWrite {
  kind: string
  label: string
  code: string
  reason: string
  actor: string
}

export interface TaxonomyWriteResult {
  row: TaxonomyRow
  /** Product rows re-scanned / cleared — only for product-linked kinds. */
  productsTouched?: number
}

export function validateWrite({ kind, label, code, reason }: Omit<TaxonomyWrite, 'actor'>): string | null {
  if (!isTaxonomyKind(kind)) return 'Unknown taxonomy kind'
  if (!label.trim()) return 'Name is required'
  if (!CODE_RE.test(code.trim().toUpperCase())) return 'Code must be 2–4 letters or digits (e.g. KUR)'
  if (reason.trim().length < MIN_REASON) return `A reason is required (min ${MIN_REASON} characters)`
  return null
}

/** Adds a value, or reactivates it if the label already exists for that kind. */
export async function addTaxonomyValue(w: TaxonomyWrite): Promise<TaxonomyWriteResult> {
  const invalid = validateWrite(w)
  if (invalid) throw new Error(invalid)

  const db = taxonomyClient()
  const { data, error } = await db
    .from(TABLE)
    .upsert({
      kind: w.kind,
      label: w.label.trim(),
      code: w.code.trim().toUpperCase(),
      is_active: true,
      added_by: w.actor,
      added_reason: w.reason.trim(),
      deactivated_by: null,
      deactivated_reason: null,
      deactivated_at: null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'kind,label' })
    .select()
    .single()
  if (error) throw new Error(error.message)
  const row = data as TaxonomyRow

  let productsTouched: number | undefined
  if (PRODUCT_LINKED_KINDS.includes(row.kind)) {
    const { data: touched, error: rpcErr } = await db.rpc('rederive_product_taxonomy')
    if (rpcErr) throw new Error(`Value saved, but product re-scan failed: ${rpcErr.message}`)
    productsTouched = touched ?? undefined
  }
  return { row, productsTouched }
}

/** Soft delete. The row and its history stay; dropdowns lose the option. */
export async function deactivateTaxonomyValue(
  rowId: number,
  reason: string,
  actor: string,
): Promise<TaxonomyWriteResult> {
  if (reason.trim().length < MIN_REASON) {
    throw new Error(`A reason is required (min ${MIN_REASON} characters)`)
  }
  const db = taxonomyClient()
  const { data, error } = await db
    .from(TABLE)
    .update({
      is_active: false,
      deactivated_by: actor,
      deactivated_reason: reason.trim(),
      deactivated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('row_id', rowId)
    .select()
    .single()
  if (error) throw new Error(error.message)
  const row = data as TaxonomyRow

  let productsTouched: number | undefined
  if (PRODUCT_LINKED_KINDS.includes(row.kind)) {
    const { data: cleared, error: clearErr } = await db.rpc('clear_taxonomy_value_from_products', {
      p_kind: row.kind,
      p_label: row.label,
    })
    if (clearErr) throw new Error(`Value retired, but product cleanup failed: ${clearErr.message}`)
    const { error: rederiveErr } = await db.rpc('rederive_product_taxonomy')
    if (rederiveErr) throw new Error(`Value retired, but product re-scan failed: ${rederiveErr.message}`)
    productsTouched = cleared ?? undefined
  }
  return { row, productsTouched }
}
