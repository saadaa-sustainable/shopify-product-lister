import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { getEnvUsers, getMembersForSession } from './user-store'

export type UserRole = 'admin' | 'uploader' | 'graphic' | 'wallet' | 'wallet_lead' | 'performance'
const ROLES: string[] = ['admin', 'uploader', 'graphic', 'wallet', 'wallet_lead', 'performance'] satisfies UserRole[]

export interface AuthUser {
  email: string
  name: string
  role: UserRole
  /** Google profile image, when the session came from Google sign-in. */
  picture?: string
}

export interface UserRecord extends AuthUser {
  password: string
}

const COOKIE = 'auth'
const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET ?? 'dev-secret-change-me')

export function getUsers(): UserRecord[] {
  const raw = process.env.USERS
  if (!raw) return []
  try {
    return JSON.parse(raw)
  } catch {
    return []
  }
}

export async function signToken(payload: AuthUser): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('7d')
    .sign(secret())
}

export async function verifyToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret())
    return payload as unknown as AuthUser
  } catch {
    return null
  }
}

export async function getAuthCookie(): Promise<string | undefined> {
  const jar = await cookies()
  return jar.get(COOKIE)?.value
}

/** Who the cookie says signed in, without checking they are still a member. */
export async function getCookieUser(): Promise<AuthUser | null> {
  const token = await getAuthCookie()
  return token ? verifyToken(token) : null
}

/** The signed-in member as they are now (the team sheet, cached ~3 min): null once removed or deactivated, and
 *  their current role, not the one in the cookie. Null too when the sheet cannot be read and nothing is cached. */
export async function getSessionUser(): Promise<AuthUser | null> {
  const session = await getCookieUser()
  if (!session) return null
  let members: { email: string; name: string; role: string; status?: string }[]
  try {
    members = await getMembersForSession()
    if (!members.length) members = getEnvUsers() // no sheet configured: the password fallback's list
  } catch { return null }
  const member = members.find(u => u.email.toLowerCase() === session.email?.toLowerCase())
  if (!member || member.status === 'deactivated' || !ROLES.includes(member.role)) return null
  return { ...session, name: member.name || session.name, role: member.role as UserRole }
}

export async function isAuthenticated(): Promise<boolean> {
  const user = await getSessionUser()
  return user !== null
}

export function cookieOptions() {
  return {
    name: COOKIE,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  }
}

export function homeForRole(role: UserRole): string {
  if (role === 'graphic') return '/graphic'
  if (role === 'wallet' || role === 'wallet_lead') return '/wallet'
  if (role === 'performance') return '/ad-links'
  return '/dashboard'
}

/** Roles that may use the product, collection and catalogue APIs (the roles proxy.ts let through before). */
export const STAFF_ROLES: readonly string[] = ['admin', 'uploader', 'graphic'] satisfies UserRole[]

/** The signed-in user if their role is staff, else null. For handlers that have their own answer for "not allowed",
 *  such as the ones the nightly job also calls with the cron key. */
export async function getStaffUser(): Promise<AuthUser | null> {
  const user = await getSessionUser().catch(() => null)
  return user && STAFF_ROLES.includes(user.role) ? user : null
}

/**
 * The sign-in check for a route handler: the signed-in user, or the response to send back (401 signed out,
 * 403 role not allowed). Call it first in every handler. proxy.ts also checks, but it is not a safe only check.
 */
export async function requireUser(allowed: readonly string[] = STAFF_ROLES): Promise<AuthUser | Response> {
  const user = await getSessionUser().catch(() => null)
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  if (!allowed.includes(user.role)) return Response.json({ error: 'Forbidden' }, { status: 403 })
  return user
}
