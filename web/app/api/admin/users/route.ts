import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser, type UserRole } from '@/lib/auth'
import { memberView } from '@/lib/member-view'
import {
  getAuthUsers, updateAuthUserRole, updateAuthUserName,
  updateAuthUserNotes, updateAuthUserStatus, type MemberStatus,
} from '@/lib/user-store'
import { inviteMember, removeMember } from '@/lib/member-actions'
import { isName, isPlainEmail, NAME_ERROR } from '@/lib/safe-text'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

const ROLES: UserRole[] = ['admin', 'uploader', 'graphic', 'wallet', 'wallet_lead', 'performance']

async function requireAdmin() {
  const user = await getSessionUser()
  return user && user.role === 'admin' ? user : null
}
/** Counts people, not rows: an address can sit on the sheet twice. */
function isLastAdmin(all: { email: string; role: string; status: string }[], email: string) {
  return all.some(u => u.email === email && u.role === 'admin')
    && new Set(all.filter(u => u.role === 'admin' && u.status === 'active').map(u => u.email)).size <= 1
}
const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

export async function GET() {
  if (!await requireAdmin()) return forbidden()
  const users = await getAuthUsers()
  return NextResponse.json({ users: users.map(memberView), mailConfigured: !!process.env.GOOGLE_APPS_SCRIPT_EMAIL_URL })
}

/** Invite: add to the sheet and email them. Signing in with that Google account is the whole
 *  onboarding. */
export async function POST(req: NextRequest) {
  const caller = await requireAdmin()
  if (!caller) return forbidden()

  const b = await req.json().catch(() => ({})) as { email?: string; name?: string; role?: string; notes?: string; status?: string }
  const email = String(b.email ?? '').trim().toLowerCase()
  const name = String(b.name ?? '').trim()
  const role = String(b.role ?? '') as UserRole
  const status: MemberStatus = b.status === 'deactivated' ? 'deactivated' : 'active'
  if (!isPlainEmail(email)) return NextResponse.json({ error: 'Enter a valid email address' }, { status: 400 })
  if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 })
  if (!isName(name)) return NextResponse.json({ error: NAME_ERROR }, { status: 400 })
  if (!ROLES.includes(role)) return NextResponse.json({ error: 'Choose a role' }, { status: 400 })

  const allowed = process.env.GOOGLE_OAUTH_ALLOWED_DOMAIN
  if (allowed && !email.endsWith(`@${allowed}`)) {
    return NextResponse.json({ error: `Only @${allowed} accounts can sign in — invite a work address` }, { status: 400 })
  }
  if ((await getAuthUsers()).some(u => u.email === email)) {
    return NextResponse.json({ error: 'That address is already on the team' }, { status: 409 })
  }

  const mailed = await inviteMember(caller, { email, name, role, status, notes: String(b.notes ?? '').trim() }, req.nextUrl.origin)
  return NextResponse.json({ ok: true, mailed })
}

/** Change name, role, notes or status. A reason is required and goes to the change log, the
 *  same way the Creator Hub does it — so the audit trail says why, not just what. */
export async function PATCH(req: NextRequest) {
  const caller = await requireAdmin()
  if (!caller) return forbidden()

  const b = await req.json().catch(() => ({})) as { email?: string; role?: string; name?: string; notes?: string; status?: string; reason?: string }
  const email = String(b.email ?? '').trim().toLowerCase()
  const reason = String(b.reason ?? '').trim()
  const all = await getAuthUsers()
  const member = all.find(u => u.email === email)
  if (!member) return NextResponse.json({ error: 'Member not found' }, { status: 404 })
  if (!reason) return NextResponse.json({ error: 'Give a reason for this change — it goes in the audit log' }, { status: 400 })

  // before any write, so a refused name leaves nothing half changed
  if (b.name !== undefined && String(b.name).trim() !== member.name) {
    const name = String(b.name).trim()
    if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    if (!isName(name)) return NextResponse.json({ error: NAME_ERROR }, { status: 400 })
  }

  const changes: string[] = []
  const lastAdmin = isLastAdmin(all, email)

  if (b.role !== undefined && b.role !== member.role) {
    const role = String(b.role) as UserRole
    if (!ROLES.includes(role)) return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
    if (email === caller.email) return NextResponse.json({ error: 'You cannot change your own role' }, { status: 400 })
    if (lastAdmin) return NextResponse.json({ error: 'That is the last active admin — promote someone else first' }, { status: 400 })
    await updateAuthUserRole(email, role); changes.push(`role ${member.role} → ${role}`)
  }
  if (b.status !== undefined && b.status !== member.status) {
    const status: MemberStatus = b.status === 'deactivated' ? 'deactivated' : 'active'
    if (email === caller.email && status === 'deactivated') return NextResponse.json({ error: 'You cannot deactivate yourself' }, { status: 400 })
    if (status === 'deactivated' && lastAdmin) return NextResponse.json({ error: 'That is the last active admin' }, { status: 400 })
    await updateAuthUserStatus(email, status); changes.push(status)
  }
  if (b.name !== undefined && String(b.name).trim() !== member.name) {
    const name = String(b.name).trim()
    await updateAuthUserName(email, name); changes.push(`renamed to ${name}`)
  }
  if (b.notes !== undefined && String(b.notes).trim() !== member.notes) {
    await updateAuthUserNotes(email, String(b.notes).trim()); changes.push('notes updated')
  }

  if (changes.length) void logChange(caller.name, caller.role, 'Member updated', `${member.name} (${email}): ${changes.join(', ')} — ${reason}`,
    { history: { area: 'users', subjectId: email, subject: member.name, changes: [...changes, `Reason: ${reason}`] } })
  return NextResponse.json({ ok: true, changes })
}

/** Remove a member. getSessionUser stops knowing them (within ~3 min on other server instances). The proxy only
 *  checks the cookie's signature, so a route that never calls getSessionUser stays reachable until it expires. */
export async function DELETE(req: NextRequest) {
  const caller = await requireAdmin()
  if (!caller) return forbidden()

  const b = await req.json().catch(() => ({})) as { email?: string }
  const email = String(b.email ?? '').trim().toLowerCase()
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 })
  if (email === caller.email) return NextResponse.json({ error: 'You cannot remove yourself' }, { status: 400 })

  const all = await getAuthUsers()
  const member = all.find(u => u.email === email)
  if (!member) return NextResponse.json({ error: 'Member not found' }, { status: 404 })
  if (isLastAdmin(all, email)) {
    return NextResponse.json({ error: 'That is the last active admin' }, { status: 400 })
  }

  await removeMember(caller, member)
  return NextResponse.json({ ok: true })
}
