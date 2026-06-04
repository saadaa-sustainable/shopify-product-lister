import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser, getUsers } from '@/lib/auth'
import { updateAuthUserPassword, getAuthUsers } from '@/lib/user-store'
import { sendEmail } from '@/lib/email'
import { logChange } from '@/lib/change-log'
import { getActiveBrand } from '@/lib/brands/server'

export const runtime = 'nodejs'

export async function PUT(req: NextRequest) {
  const caller = await getSessionUser()
  if (!caller || caller.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { email, newPassword } = await req.json()
  if (!email || !newPassword || newPassword.length < 6) {
    return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 })
  }

  const users = await getAuthUsers()
  const user = users.find(u => u.email === email) ?? getUsers().find(u => u.email === email)
  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 })
  }

  try {
    await updateAuthUserPassword(email, newPassword)
    const brand = await getActiveBrand()
    logChange(caller.name, caller.role, 'Password Changed', `Password updated for ${user.name} (${email})`, process.env[brand.sheets.sheetIdEnvKey])

    await sendEmail(
      `Password changed: ${user.name}`,
      'Password Changed',
      [
        { label: 'Name',       value: user.name },
        { label: 'Email',      value: email },
        { label: 'Changed by', value: caller.name },
        { label: 'Time',       value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
      ],
      'Password has been updated in the auth_users sheet. The new password takes effect immediately on next login.'
    )

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
