import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getAuthUsers, getEnvUsers, addAuthUser, removeAuthUser, updateAuthUserRole } from '@/lib/user-store'
import { sendEmail } from '@/lib/email'
import { logChange } from '@/lib/change-log'
import type { UserRole } from '@/lib/auth'

export const runtime = 'nodejs'

async function requireAdmin(req: NextRequest) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  return user
}

// GET — list all users
export async function GET(req: NextRequest) {
  const check = await requireAdmin(req)
  if (check instanceof NextResponse) return check
  let users: Awaited<ReturnType<typeof getAuthUsers>> = []
  try {
    users = await getAuthUsers()
  } catch {
    users = []
  }
  if (users.length === 0) {
    users = getEnvUsers().map((user, index) => ({
      ...user,
      role: user.role as UserRole,
      position: index + 1,
      addedAt: '',
    }))
  }
  return NextResponse.json({ users })
}

// POST — add a new user
export async function POST(req: NextRequest) {
  const caller = await requireAdmin(req)
  if (caller instanceof NextResponse) return caller

  const { email, name, role, password } = await req.json()
  if (!email || !name || !role || !password) {
    return NextResponse.json({ error: 'All fields required' }, { status: 400 })
  }
  if (password.length < 6) {
    return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 })
  }
  if (!['admin', 'uploader', 'graphic'].includes(role)) {
    return NextResponse.json({ error: 'Invalid role' }, { status: 400 })
  }

  const existing = await getAuthUsers()
  if (existing.find(u => u.email.toLowerCase() === email.toLowerCase())) {
    return NextResponse.json({ error: 'User already exists' }, { status: 409 })
  }

  await addAuthUser({ email, name, role: role as UserRole, password })
  logChange(caller.name, caller.role, 'Member Added', `${name} (${email}) added with role: ${role}`)

  await sendEmail(
    `New team member added: ${name}`,
    'New Team Member Added',
    [
      { label: 'Name',      value: name },
      { label: 'Email',     value: email },
      { label: 'Role',      value: role },
      { label: 'Added by',  value: caller.name },
      { label: 'Time',      value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
    ]
  )

  return NextResponse.json({ ok: true })
}

// DELETE — remove a user  (pass email in body)
export async function DELETE(req: NextRequest) {
  const caller = await requireAdmin(req)
  if (caller instanceof NextResponse) return caller

  const { email } = await req.json()
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 })
  if (email.toLowerCase() === caller.email.toLowerCase()) {
    return NextResponse.json({ error: 'Cannot remove yourself' }, { status: 400 })
  }

  const existing = await getAuthUsers()
  const user = existing.find(u => u.email.toLowerCase() === email.toLowerCase())
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  await removeAuthUser(email)
  logChange(caller.name, caller.role, 'Member Removed', `${user.name} (${user.email}) removed`)

  await sendEmail(
    `Team member removed: ${user.name}`,
    'Team Member Removed',
    [
      { label: 'Name',       value: user.name },
      { label: 'Email',      value: user.email },
      { label: 'Role',       value: user.role },
      { label: 'Removed by', value: caller.name },
      { label: 'Time',       value: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
    ]
  )

  return NextResponse.json({ ok: true })
}

// PATCH — update role
export async function PATCH(req: NextRequest) {
  const caller = await requireAdmin(req)
  if (caller instanceof NextResponse) return caller

  const { email, role } = await req.json()
  if (!email || !role) return NextResponse.json({ error: 'email and role required' }, { status: 400 })
  if (!['admin', 'uploader', 'graphic'].includes(role)) return NextResponse.json({ error: 'Invalid role' }, { status: 400 })

  const existing = await getAuthUsers()
  const user = existing.find(u => u.email.toLowerCase() === email.toLowerCase())
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  await updateAuthUserRole(email, role as UserRole)
  logChange(caller.name, caller.role, 'Role Changed', `${user.name} (${user.email}): ${user.role} → ${role}`)

  await sendEmail(
    `Role changed: ${user.name} → ${role}`,
    'Team Member Role Updated',
    [
      { label: 'Name',        value: user.name },
      { label: 'Email',       value: user.email },
      { label: 'Old role',    value: user.role },
      { label: 'New role',    value: role },
      { label: 'Changed by',  value: caller.name },
    ]
  )

  return NextResponse.json({ ok: true })
}
