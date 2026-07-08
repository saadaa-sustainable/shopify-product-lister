'use client'

import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { LogOut } from 'lucide-react'
import { cn } from '@/lib/utils'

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
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.94 }}
      aria-label="Sign out"
      className={cn(
        'flex items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] rounded-full text-sm font-medium',
        'bg-[var(--glass-bg)] border border-[var(--glass-border)] backdrop-blur-[var(--glass-blur)]',
        'text-[var(--text-secondary)] transition-[transform,opacity] shadow-[var(--shadow-xs)]',
        'hover:text-[var(--error-text)] hover:border-[var(--error-mid)] hover:bg-[var(--error-bg)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
      )}
    >
      <LogOut className="w-4 h-4" aria-hidden="true" />
      <span className="hidden sm:block">Sign out</span>
    </motion.button>
  )
}
