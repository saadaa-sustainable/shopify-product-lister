import { NextRequest, NextResponse } from 'next/server'
import { signToken, cookieOptions, getUsers, homeForRole } from '@/lib/auth'
import { getAuthUsers, getEnvUsers } from '@/lib/user-store'

export const runtime = 'nodejs'

/** Password sign-in is retired. It stays wired only as the fallback for a deployment where
 *  Google OAuth is not configured yet, so nobody is locked out between the two. Once the Google
 *  credentials are set this route refuses, and the login page stops offering it. */
export async function POST(req: NextRequest) {
  if (process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET) {
    return NextResponse.json({ error: 'Password sign-in is disabled. Use Sign in with Google.' }, { status: 403 })
  }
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

