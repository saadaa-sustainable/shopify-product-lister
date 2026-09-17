import { NextRequest, NextResponse } from 'next/server'
import { signToken, cookieOptions, homeForRole } from '@/lib/auth'
import { exchangeCode, googleConfigured } from '@/lib/google-oauth'
import { getAuthUsers, touchLogin } from '@/lib/user-store'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

/** Google sends the browser back here. Google has proved who they are; the team sheet decides
 *  whether they get in and with which role. Every failure lands on /login with a reason code the
 *  page turns into a sentence, never a raw error. */
export async function GET(req: NextRequest) {
  const fail = (code: string) => {
    const res = NextResponse.redirect(new URL(`/login?error=${code}`, req.url))
    res.cookies.set({ name: 'oauth_state', value: '', maxAge: 0, path: '/' })
    return res
  }
  if (!googleConfigured()) return fail('config')

  const { searchParams, origin } = req.nextUrl
  if (searchParams.get('error')) return fail('cancelled')
  const code = searchParams.get('code')
  const state = searchParams.get('state')
  const expected = req.cookies.get('oauth_state')?.value
  if (!code || !state || !expected || state !== expected) return fail('state')

  let identity
  try { identity = await exchangeCode(code, origin) }
  catch (e) { return fail(e instanceof Error && /accounts can sign in/.test(e.message) ? 'domain' : 'google') }

  const member = (await getAuthUsers()).find(u => u.email.toLowerCase() === identity.email)
  if (!member) return fail('not_invited')
  if (member.status === 'deactivated') return fail('deactivated')

  const token = await signToken({ email: member.email, name: member.name || identity.name, role: member.role, picture: identity.picture ?? undefined })
  const res = NextResponse.redirect(new URL(homeForRole(member.role), req.url))
  res.cookies.set({ ...cookieOptions(), value: token })
  res.cookies.set({ name: 'oauth_state', value: '', maxAge: 0, path: '/' })

  // Best effort: a failed sheet write must not block a valid sign-in.
  void touchLogin(member.email, identity.picture).catch(() => {})
  void logChange(member.name || identity.name, member.role, 'Signed in', `Google sign-in · ${member.email}`)
  return res
}
