import { NextRequest, NextResponse } from 'next/server'
import { ONE_TOOL_ROLES, pathOpenToRole } from './lib/wallet-rules'

// /brand is public so next/image can fetch the sidebar logo without a session cookie.
const PUBLIC_PATHS = ['/login', '/api/auth/login', '/api/auth/google', '/products_template.xlsx', '/brand/']
const VALID_ROLES = new Set(['admin', 'uploader', 'graphic', ...Object.keys(ONE_TOOL_ROLES)])

const ROUTE_ROLES: [string, string[]][] = [
  ['/admin', ['admin']],
  ['/graphic', ['admin', 'graphic']],
  ['/dashboard', ['admin', 'uploader']],
  ['/content-vault', ['admin', 'uploader', 'graphic']],
  ['/api/content-vault', ['admin', 'uploader', 'graphic']],
]

// Keep token verification local to proxy so the request boundary stays lightweight.
async function verifyJwt(token: string, secret: string): Promise<Record<string, unknown> | null> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null

    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    )

    const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    const sig = Uint8Array.from(atob(parts[2].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
    const valid = await crypto.subtle.verify('HMAC', key, sig, data)
    if (!valid) return null

    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

export function isCronRequest(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  return req.headers.get('authorization') === `Bearer ${secret}` || req.headers.get('x-cron-key') === secret
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (PUBLIC_PATHS.some(p => pathname.startsWith(p))) return NextResponse.next()

  // Cron traffic has no session cookie: Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`
  // and the nightly route calls its task routes with `x-cron-key: <CRON_SECRET>`. Each route
  // re-checks the secret itself; without this pass-through every nightly call died here with 401.
  if (pathname.startsWith('/api/') && isCronRequest(req)) return NextResponse.next()

  // Shopify webhooks have no session either: they carry X-Shopify-Hmac-Sha256, and each route under
  // /api/webhooks/ refuses any request whose signature doesn't match SHOPIFY_WEBHOOK_SECRET.
  if (pathname.startsWith('/api/webhooks/') && req.headers.has('x-shopify-hmac-sha256')) return NextResponse.next()

  // Content Vault server-to-server calls have no session either: they carry x-content-vault-key,
  // and every route under /api/integrations/content-vault/ refuses a key that isn't SAADAA_LISTER_API_KEY.
  if (pathname.startsWith('/api/integrations/content-vault/') && req.headers.has('x-content-vault-key')) return NextResponse.next()

  const token = req.cookies.get('auth')?.value
  if (!token) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return NextResponse.redirect(new URL('/login', req.url))
  }

  const secret = process.env.AUTH_SECRET ?? 'dev-secret-change-me'
  const payload = await verifyJwt(token, secret)

  if (!payload) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return NextResponse.redirect(new URL('/login', req.url))
  }

  const role = payload.role as string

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

  // Store credit and performance roles: deny by default (lib/wallet-rules pathOpenToRole).
  if (!pathOpenToRole(role, pathname)) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    return NextResponse.redirect(new URL(ONE_TOOL_ROLES[role][0], req.url))
  }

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
