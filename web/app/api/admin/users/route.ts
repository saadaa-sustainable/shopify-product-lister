import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser, type UserRole } from '@/lib/auth'
import { getAuthUsers, addAuthUser, removeAuthUser, updateAuthUserRole, updateAuthUserName } from '@/lib/user-store'
import { sendEmail, sendInvite } from '@/lib/email'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

const ROLES: UserRole[] = ['admin', 'uploader', 'graphic']
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function requireAdmin() {
  const user = await getSessionUser()
  return user && user.role === 'admin' ? user : null
}
const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })
const when = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })

/** Members as the panel shows them. Passwords never leave the server — there are none to send. */
export async function GET() {
  if (!await requireAdmin()) return forbidden()
  const users = await getAuthUsers()
  return NextResponse.json({
    users: users.map(u => ({
      email: u.email, name: u.name, role: u.role, position: u.position,
      addedAt: u.addedAt, invitedBy: u.invitedBy, lastLogin: u.lastLogin, picture: u.picture,
    })),
    mailConfigured: !!process.env.GOOGLE_APPS_SCRIPT_EMAIL_URL,
  })
}

/** Invite: add the address to the sheet and email them. Signing in with that Google account is
 *  the whole onboarding — nothing else to set up. */
export async function POST(req: NextRequest) {
  const caller = await requireAdmin()
  if (!caller) return forbidden()

  const body = await req.json().catch(() => ({})) as { email?: string; name?: string; role?: string }
  const email = String(body.email ?? '').trim().toLowerCase()
  const name = String(body.name ?? '').trim()
  const role = String(body.role ?? '') as UserRole
  if (!EMAIL.test(email)) return NextResponse.json({ error: 'Enter a valid email address' }, { status: 400 })
  if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 })
  if (!ROLES.includes(role)) return NextResponse.json({ error: 'Choose a role' }, { status: 400 })

  const allowed = process.env.GOOGLE_OAUTH_ALLOWED_DOMAIN
  if (allowed && !email.endsWith(`@${allowed}`)) {
    return NextResponse.json({ error: `Only @${allowed} accounts can sign in — invite a work address` }, { status: 400 })
  }

  if ((await getAuthUsers()).some(u => u.email === email)) {
    return NextResponse.json({ error: 'That address is already on the team' }, { status: 409 })
  }

  await addAuthUser({ email, name, role, invitedBy: caller.email })
  void logChange(caller.name, caller.role, 'Member invited', `${name} (${email}) as ${role}`)

  const loginUrl = `${req.nextUrl.origin}/login`
  const mailed = await sendInvite({ to: email, name, role, invitedBy: caller.name, loginUrl })
  void sendEmail(`New team member: ${name}`, 'New team member', [
    { label: 'Name', value: name }, { label: 'Email', value: email }, { label: 'Role', value: role },
    { label: 'Invited by', value: caller.name }, { label: 'Time', value: when() },
  ])
  return NextResponse.json({ ok: true, mailed })
}

/** Change a member's role or name. */
export async function PATCH(req: NextRequest) {
  const caller = await requireAdmin()
  if (!caller) return forbidden()

  const body = await req.json().catch(() => ({})) as { email?: string; role?: string; name?: string }
  const email = String(body.email ?? '').trim().toLowerCase()
  const member = (await getAuthUsers()).find(u => u.email === email)
  if (!member) return NextResponse.json({ error: 'Member not found' }, { status: 404 })

  if (body.role !== undefined) {
    const role = String(body.role) as UserRole
    if (!ROLES.includes(role)) return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
    if (email === caller.email && role !== 'admin') {
      return NextResponse.json({ error: 'You cannot remove your own admin access' }, { status: 400 })
    }
    if (member.role === 'admin' && role !== 'admin') {
      const admins = (await getAuthUsers()).filter(u => u.role === 'admin').length
      if (admins <= 1) return NextResponse.json({ error: 'That is the last admin — promote someone else first' }, { status: 400 })
    }
    await updateAuthUserRole(email, role)
    void logChange(caller.name, caller.role, 'Role changed', `${member.name} (${email}): ${member.role} → ${role}`)
  }
  if (body.name !== undefined) {
    const name = String(body.name).trim()
    if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    await updateAuthUserName(email, name)
  }
  return NextResponse.json({ ok: true })
}

/** Remove a member. Their next request fails at the proxy; nothing else to revoke. */
export async function DELETE(req: NextRequest) {
  const caller = await requireAdmin()
  if (!caller) return forbidden()

  const body = await req.json().catch(() => ({})) as { email?: string }
  const email = String(body.email ?? '').trim().toLowerCase()
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 })
  if (email === caller.email) return NextResponse.json({ error: 'You cannot remove yourself' }, { status: 400 })

  const member = (await getAuthUsers()).find(u => u.email === email)
  if (!member) return NextResponse.json({ error: 'Member not found' }, { status: 404 })
  if (member.role === 'admin') {
    const admins = (await getAuthUsers()).filter(u => u.role === 'admin').length
    if (admins <= 1) return NextResponse.json({ error: 'That is the last admin' }, { status: 400 })
  }

  await removeAuthUser(email)
  void logChange(caller.name, caller.role, 'Member removed', `${member.name} (${email})`)
  void sendEmail(`Team member removed: ${member.name}`, 'Team member removed', [
    { label: 'Name', value: member.name }, { label: 'Email', value: email }, { label: 'Role', value: member.role },
    { label: 'Removed by', value: caller.name }, { label: 'Time', value: when() },
  ])
  return NextResponse.json({ ok: true })
}
