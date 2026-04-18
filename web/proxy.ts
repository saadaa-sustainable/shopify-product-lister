import { NextRequest, NextResponse } from 'next/server'
import { jwtVerify } from 'jose'

const PUBLIC_PATHS = ['/login', '/api/auth/login', '/products_template.xlsx']
const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET ?? 'dev-secret-change-me')
const VALID_ROLES = new Set(['admin', 'uploader', 'graphic'])

// Which roles are allowed per route prefix
const ROUTE_ROLES: [string, string[]][] = [
  ['/admin',     ['admin']],
  ['/graphic',   ['admin', 'graphic']],
  ['/dashboard', ['admin', 'uploader', 'graphic']],
]

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (PUBLIC_PATHS.some(p => pathname.startsWith(p))) return NextResponse.next()

  const token = req.cookies.get('auth')?.value
  if (!token) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return NextResponse.redirect(new URL('/login', req.url))
  }

  let role: string
  try {
    const { payload } = await jwtVerify(token, secret())
    role = payload.role as string
  } catch {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return NextResponse.redirect(new URL('/login', req.url))
  }

  // Unknown role (e.g. stale cookie from old auth system) → clear and force re-login
  if (!VALID_ROLES.has(role)) {
    if (pathname.startsWith('/api/')) {
      const r = NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      r.cookies.delete('auth')
      return r
    }
    const r = NextResponse.redirect(new URL('/login', req.url))
    r.cookies.delete('auth')
    return r
  }

  // Role-based route protection
  for (const [prefix, allowed] of ROUTE_ROLES) {
    if (pathname.startsWith(prefix) && !allowed.includes(role)) {
      if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      const home = role === 'graphic' ? '/graphic' : '/dashboard'
      return NextResponse.redirect(new URL(home, req.url))
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
