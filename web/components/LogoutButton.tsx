'use client'

import { useRouter } from 'next/navigation'

export default function LogoutButton() {
  const router = useRouter()

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  return (
    <button
      onClick={logout}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium transition-all hover:opacity-80 active:scale-95"
      style={{ color: 'var(--text2)', borderColor: 'var(--border2)', background: 'var(--surface2)' }}
    >
      <span className="text-base leading-none">🚪</span>
      <span className="hidden sm:block">Sign out</span>
    </button>
  )
}
