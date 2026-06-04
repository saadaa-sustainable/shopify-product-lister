import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { resolveBrandId } from '@/lib/brands'
import { BRAND_COOKIE } from '@/lib/brands/server'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const { brandId } = await req.json() as { brandId?: string }
  const resolved = resolveBrandId(brandId)
  const res = NextResponse.json({ ok: true, brandId: resolved })
  res.cookies.set(BRAND_COOKIE, resolved, {
    httpOnly: true, sameSite: 'lax', path: '/',
    secure: process.env.NODE_ENV === 'production',
  })
  return res
}
