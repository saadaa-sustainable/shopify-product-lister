import { NextRequest, NextResponse } from 'next/server'
import { signToken, cookieOptions, getUsers, homeForRole } from '@/lib/auth'
import { getAuthUsers, getEnvUsers } from '@/lib/user-store'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const { email, password } = await req.json()
  if (!email || !password) {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
  }

  // Primary: auth_users Google Sheet (seeds from env var on first run)
  let sheetUsers = await getAuthUsers()

  // Fallback: env var USERS if sheet not configured
  if (sheetUsers.length === 0) sheetUsers = getEnvUsers() as typeof sheetUsers

  const user = sheetUsers.find(u => u.email.toLowerCase() === email.toLowerCase())
  if (!user || password !== user.password) {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
  }

  // Keep lib/auth.ts getUsers() for role/name info as secondary source
  // auth_users sheet is authoritative
  const token = await signToken({ email: user.email, name: user.name, role: user.role })
  const res = NextResponse.json({ ok: true, role: user.role, redirect: homeForRole(user.role) })
  res.cookies.set({ ...cookieOptions(), value: token })
  return res
}

// Keep for compatibility — lib/auth.ts getUsers() still used in other places
export { getUsers }
