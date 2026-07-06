'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { IconLogout, IconLoader } from '@/components/ui/icons'

export default function LogoutButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function logout() {
    setBusy(true)
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  return (
    <motion.button
      onClick={logout}
      disabled={busy}
      aria-label={busy ? 'Signing out' : 'Sign out'}
      title={busy ? 'Signing out' : 'Sign out'}
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.94 }}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors"
      style={{
        color: 'var(--text-secondary)',
        borderColor: 'var(--border-mid)',
        background: 'var(--bg-muted)',
        minHeight: 36,
        opacity: busy ? 0.6 : 1,
      }}
    >
      <span className={busy ? 'spin inline-flex' : 'inline-flex'}>
        {busy ? <IconLoader size={15} /> : <IconLogout size={15} />}
      </span>
      <span className="hidden sm:block">Sign out</span>
    </motion.button>
  )
}
