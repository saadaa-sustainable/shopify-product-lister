import { NextRequest, NextResponse } from 'next/server'
import { jwtVerify } from 'jose'

const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET ?? 'dev-secret-change-me')

// Which roles can access which route prefixes
const ROUTE_ROLES: [string, string[]][] = [
  ['/admin',     ['admin']],
  ['/graphic',   ['admin', 'graphic']],
  ['/dashboard', ['admin', 'uploader', 'graphic']],
  ['/api/shopify', ['admin', 'uploader', 'graphic']],
  ['/api/sheets',  ['admin', 'uploader', 'graphic']],
  ['/api/enrich',  ['admin', 'uploader', 'graphic']],
]

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  // Always allow public paths
  if (
    pathname.startsWith('/login') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/_next') ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next()
  }

  const token = req.cookies.get('auth')?.value

  // No token → redirect to login (pages) or 401 (API)
  if (!token) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.redirect(new URL('/login', req.url))
  }

  // Verify token and extract role
  let role: string
  try {
    const { payload } = await jwtVerify(token, secret())
    role = payload.role as string
  } catch {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.redirect(new URL('/login', req.url))
  }

  // Check route-level role restriction
  for (const [prefix, allowed] of ROUTE_ROLES) {
    if (pathname.startsWith(prefix) && !allowed.includes(role)) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
      // Redirect to their home
      const home = role === 'graphic' ? '/graphic' : '/dashboard'
      return NextResponse.redirect(new URL(home, req.url))
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
