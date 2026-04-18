import { NextRequest, NextResponse } from 'next/server'
import { signToken, cookieOptions } from '@/lib/auth'

export async function POST(req: NextRequest) {
  const { password } = await req.json()
  const expected = process.env.APP_PASSWORD

  if (!expected || password !== expected) {
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 })
  }

  const token = await signToken({ role: 'user' })
  const res = NextResponse.json({ ok: true })
  res.cookies.set({ ...cookieOptions(), value: token })
  return res
}
