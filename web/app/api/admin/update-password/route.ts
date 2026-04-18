import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser, getUsers } from '@/lib/auth'

export const runtime = 'nodejs'

export async function PUT(req: NextRequest) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { email, newPassword } = await req.json()
  if (!email || !newPassword || newPassword.length < 6) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const users = getUsers()
  if (!users.find(u => u.email === email)) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 })
  }

  const updated = users.map(u => u.email === email ? { ...u, password: newPassword } : u)
  return NextResponse.json({ usersJson: JSON.stringify(updated) })
}
