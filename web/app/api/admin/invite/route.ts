import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getAuthUsers } from '@/lib/user-store'
import { sendInvite } from '@/lib/email'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

/** Resend the invitation to someone already on the sheet — for the member who lost it, or the
 *  one who was added before mail was configured. */
export async function POST(req: NextRequest) {
  const caller = await getSessionUser()
  if (!caller || caller.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json().catch(() => ({})) as { email?: string }
  const email = String(body.email ?? '').trim().toLowerCase()
  const member = (await getAuthUsers()).find(u => u.email === email)
  if (!member) return NextResponse.json({ error: 'Member not found' }, { status: 404 })
  if (!process.env.GOOGLE_APPS_SCRIPT_EMAIL_URL) {
    return NextResponse.json({ error: 'Email is not configured on this deployment (GOOGLE_APPS_SCRIPT_EMAIL_URL)' }, { status: 501 })
  }

  const mailed = await sendInvite({ to: email, name: member.name, role: member.role, invitedBy: caller.name, loginUrl: `${req.nextUrl.origin}/login` })
  if (!mailed) return NextResponse.json({ error: 'The mail service did not accept the message' }, { status: 502 })
  void logChange(caller.name, caller.role, 'Invite resent', `${member.name} (${email})`,
    { history: { area: 'users', subjectId: email, subject: member.name } })
  return NextResponse.json({ ok: true })
}
