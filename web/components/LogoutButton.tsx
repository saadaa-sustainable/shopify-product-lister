'use client'

import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { LogOut } from 'lucide-react'

export default function LogoutButton() {
  const router = useRouter()

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  return (
    <motion.button
      onClick={logout}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.95 }}
      aria-label="Sign out"
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors"
      style={{
        color: 'var(--text-secondary)',
        borderColor: 'var(--border-mid)',
        background: 'var(--bg-muted)',
      }}
    >
      <LogOut className="w-4 h-4" aria-hidden="true" />
      <span className="hidden sm:block">Sign out</span>
    </motion.button>
  )
}
