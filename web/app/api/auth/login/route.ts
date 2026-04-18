import { NextRequest, NextResponse } from 'next/server'
import { signToken, cookieOptions, getUsers, homeForRole } from '@/lib/auth'

export async function POST(req: NextRequest) {
  const { email, password } = await req.json()

  const users = getUsers()
  const user = users.find(u => u.email === email && u.password === password)

  if (!user) {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
  }

  const token = await signToken({ email: user.email, name: user.name, role: user.role })
  const res = NextResponse.json({ ok: true, role: user.role, redirect: homeForRole(user.role) })
  res.cookies.set({ ...cookieOptions(), value: token })
  return res
}
