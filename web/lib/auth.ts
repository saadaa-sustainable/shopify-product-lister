import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'

export type UserRole = 'admin' | 'uploader' | 'graphic'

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

export async function getSessionUser(): Promise<AuthUser | null> {
  const token = await getAuthCookie()
  if (!token) return null
  return verifyToken(token)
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
  return '/dashboard'
}
