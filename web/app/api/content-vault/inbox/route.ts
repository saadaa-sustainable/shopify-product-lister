import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'
import { withContext } from '@/lib/content-vault/context'
import { ROLES } from '@/lib/content-vault/contract'
import { approveSubmission, rejectSubmission, reviewModeFromEnv, ReviewError, submissionProblems } from '@/lib/content-vault/review'

/**
 * Content Vault approvals (Lister UI, session auth: admin or graphic).
 *   GET  → every submission (pending first) for the /content-vault page
 *   POST { action: 'approve' | 'reject', idempotencyKey, note? }
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const REVIEWER_ROLES = new Set(['admin', 'uploader', 'graphic'])

async function reviewer() {
  const user = await getSessionUser()
  return user && REVIEWER_ROLES.has(user.role) ? user : null
}

const DENIED = { error: 'Only admin and graphic team members can review Content Vault transfers' }

export async function GET() {
  const user = await reviewer()
  if (!user) return NextResponse.json(DENIED, { status: 403 })
  try {
    return await withContext(async ({ target, store, media }) => {
      const rank = { pending_review: 0, rejected: 1, approved: 2, superseded: 3 } as const
      const subs = store.listSubmissions().sort((a, b) => rank[a.status] - rank[b.status] || b.submittedAt.localeCompare(a.submittedAt))
      const submissions = await Promise.all(
        subs.map(async s => ({
          ...s,
          payload: {
            ...s.payload,
            media: s.payload.media.map(m => ({ ...m, attachment: undefined, previewUrl: m.attachmentFile ? media.url(m.attachmentFile) : m.url })),
          },
          problems: await submissionProblems(s, media),
          receipt: store.getReceipt(s.idempotencyKey),
        })),
      )
      return NextResponse.json({ submissions, target: { kind: target.kind, label: target.label }, reviewMode: reviewModeFromEnv(), you: { name: user.name, role: ROLES.finalApprover } })
    })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 503 })
  }
}

export async function POST(req: NextRequest) {
  const user = await reviewer()
  if (!user) return NextResponse.json(DENIED, { status: 403 })
  const body = (await req.json().catch(() => ({}))) as { action?: string; idempotencyKey?: string; note?: string; items?: unknown[]; force?: boolean }
  const key = String(body.idempotencyKey ?? '')
  const who = user.name || user.email
  try {
    return await withContext(async ({ target, store, media }) => {
      if (body.action === 'approve' || body.action === 'final_approve') {
        const receipt = await approveSubmission(target, store, key, who, media, ROLES.finalApprover, { force: Boolean(body.force) })
        void Promise.resolve(logChange(who, user.role, 'Content Vault Approved', `${receipt.itemId} → ${receipt.placements.length} images on product ${receipt.shopifyProductId} (${target.kind})`)).catch(() => {})
        return NextResponse.json({ ok: true, receipt })
      }
      if (body.action === 'reject' || body.action === 'final_rework') {
        const sub = rejectSubmission(store, key, who, Array.isArray(body.items) ? body.items : String(body.note ?? ''), ROLES.finalApprover)
        void Promise.resolve(logChange(who, user.role, 'Content Vault Rejected', `${sub.itemId}: ${sub.note}`)).catch(() => {})
        return NextResponse.json({ ok: true, submission: sub })
      }
      return NextResponse.json({ error: 'action must be final_approve or final_rework' }, { status: 400 })
    })
  } catch (e) {
    const status = e instanceof ReviewError ? e.status : 500
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })
  }
}
