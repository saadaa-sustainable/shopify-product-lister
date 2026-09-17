import { NextRequest, NextResponse } from 'next/server'
import { authorizationUrl, googleConfigured } from '@/lib/google-oauth'

export const runtime = 'nodejs'

/** Start Google sign-in. Sets a short-lived state cookie the callback checks, so a callback
 *  that did not begin here is rejected. */
export function GET(req: NextRequest) {
  if (!googleConfigured()) return NextResponse.redirect(new URL('/login?error=config', req.url))
  const state = crypto.randomUUID()
  const res = NextResponse.redirect(authorizationUrl(req.nextUrl.origin, state))
  res.cookies.set({
    name: 'oauth_state', value: state, httpOnly: true, sameSite: 'lax', path: '/',
    secure: process.env.NODE_ENV === 'production', maxAge: 600,
  })
  return res
}
