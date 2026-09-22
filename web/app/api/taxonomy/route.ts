import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import {
  addTaxonomyValue,
  deactivateTaxonomyValue,
  listTaxonomy,
  TaxonomyConfigError,
} from '@/lib/product-taxonomy'

export const runtime = 'nodejs'

/**
 * The masters are shared with the DAM and written with the Supabase service
 * key, which bypasses RLS — so every write must be gated here. Reads are open
 * to any signed-in user (the Upload step needs the vocabulary); only admins may
 * add or retire a value.
 */
async function requireUser() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  return user
}

async function requireAdmin() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (user.role !== 'admin') {
    return NextResponse.json({ error: 'Only admins can change the masters' }, { status: 403 })
  }
  return user
}

function failure(e: unknown) {
  if (e instanceof TaxonomyConfigError) {
    return NextResponse.json({ error: e.message }, { status: 503 })
  }
  return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 })
}

export async function GET() {
  const user = await requireUser()
  if (user instanceof NextResponse) return user
  try {
    return NextResponse.json({ values: await listTaxonomy() })
  } catch (e) {
    return failure(e)
  }
}

export async function POST(req: NextRequest) {
  const user = await requireAdmin()
  if (user instanceof NextResponse) return user
  try {
    const { kind, label, code, reason } = await req.json()
    const { row, productsTouched } = await addTaxonomyValue({
      kind: String(kind ?? ''),
      label: String(label ?? ''),
      code: String(code ?? ''),
      reason: String(reason ?? ''),
      actor: user.email,
    })
    await logChange(
      user.name, user.role, 'Master: add value',
      `${row.kind}: ${row.label} (${row.code}) — ${row.added_reason}`,
      { history: { area: 'product_master', subject: `${row.kind}: ${row.label}` } },
    ).catch(() => {})
    return NextResponse.json({ value: row, productsTouched })
  } catch (e) {
    return failure(e)
  }
}

export async function PATCH(req: NextRequest) {
  const user = await requireAdmin()
  if (user instanceof NextResponse) return user
  try {
    const { rowId, reason } = await req.json()
    const id = Number(rowId)
    if (!Number.isFinite(id)) return NextResponse.json({ error: 'rowId is required' }, { status: 400 })
    const { row, productsTouched } = await deactivateTaxonomyValue(id, String(reason ?? ''), user.email)
    await logChange(
      user.name, user.role, 'Master: deactivate value',
      `${row.kind}: ${row.label} — ${row.deactivated_reason}`,
      { history: { area: 'product_master', subject: `${row.kind}: ${row.label}` } },
    ).catch(() => {})
    return NextResponse.json({ value: row, productsTouched })
  } catch (e) {
    return failure(e)
  }
}
