import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser, type UserRole } from '@/lib/auth'
import { inviteMember, removeMember } from '@/lib/member-actions'
import { getFreshAuthUsers } from '@/lib/user-store'
import { isWalletManager, STORE_CREDIT_ROLES, teamAddError, teamRemoveError } from '@/lib/wallet-rules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Wallet → Team: a store credit lead (or an admin) manages the people who can use Wallet.
 *  GET → those members; POST { email, name?, role? } adds one; DELETE { email } removes one.
 *  Who may add or remove whom: lib/wallet-rules teamAddError / teamRemoveError. No role changes here. */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const err = (error: string, status: number) => NextResponse.json({ error }, { status })

async function manager() {
  const user = await getSessionUser()
  if (!user) return { res: err('Unauthorized', 401) }
  if (!isWalletManager(user.role)) return { res: err('Forbidden', 403) }
  return { user }
}

export async function GET() {
  const a = await manager()
  if (a.res) return a.res
  const members = (await getFreshAuthUsers()).filter(u => STORE_CREDIT_ROLES.includes(u.role))
  return NextResponse.json({ members: members.map(({ name, email, role, status }) => ({ name, email, role, status })) })
}

export async function POST(req: NextRequest) {
  const a = await manager()
  if (a.res) return a.res
  const caller = a.user!
  const b = await req.json().catch(() => ({})) as { email?: string; name?: string; role?: string }
  const email = String(b.email ?? '').trim().toLowerCase()
  if (!EMAIL.test(email)) return err('Enter a valid email address', 400)
  const role = String(b.role || 'wallet')
  const denied = teamAddError(caller.role, role)
  if (denied) return err(denied, 403)
  // Work addresses only. Without the sign-in domain setting, a lead is held to their own domain.
  const domain = process.env.GOOGLE_OAUTH_ALLOWED_DOMAIN || (caller.role === 'admin' ? '' : caller.email.split('@')[1])
  if (domain && !email.endsWith(`@${domain}`)) return err(`Use a work address ending in @${domain}`, 400)
  const taken = teamAddError(caller.role, role, (await getFreshAuthUsers()).find(u => u.email === email))
  if (taken) return err(taken, 409)

  const name = String(b.name ?? '').trim() || email.split('@')[0]
  const mailed = await inviteMember(caller, { email, name, role: role as UserRole, status: 'active', notes: '' }, req.nextUrl.origin)
  return NextResponse.json({ ok: true, mailed })
}

export async function DELETE(req: NextRequest) {
  const a = await manager()
  if (a.res) return a.res
  const caller = a.user!
  const b = await req.json().catch(() => ({})) as { email?: string }
  const email = String(b.email ?? '').trim().toLowerCase()
  const member = (await getFreshAuthUsers()).find(u => u.email === email)
  if (!member) return err('Member not found', 404)
  const denied = teamRemoveError(caller, member)
  if (denied) return err(denied, 403)
  await removeMember(caller, member)
  return NextResponse.json({ ok: true })
}
