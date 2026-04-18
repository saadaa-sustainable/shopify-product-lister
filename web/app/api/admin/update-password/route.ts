import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser, getUsers } from '@/lib/auth'
import { setPasswordOverride } from '@/lib/user-store'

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

  const users = getUsers()
  if (!users.find(u => u.email === email)) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 })
  }

  try {
    await setPasswordOverride(email, newPassword)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
