'use client'

import { motion } from 'framer-motion'
import LogoutButton from '@/components/LogoutButton'
import ThemeToggle from '@/components/ThemeToggle'
import NavLinks from '@/components/NavLinks'
import BrandSwitcher from '@/components/BrandSwitcher'
import { useBrand } from '@/context/brand'

interface Props {
  user: { name: string; role: string }
  current: 'dashboard' | 'graphic' | 'admin' | 'duplicate' | 'customer-tagger'
  allowedBrands: { id: string; label: string }[]
}

export default function AppHeader({ user, current, allowedBrands }: Props) {
  const brand = useBrand()

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="header"
    >
      <div className="flex items-center justify-between px-4 md:px-6 py-3">
        <div className="flex items-center gap-4">
          {/* Logo */}
          <motion.div
            whileHover={{ scale: 1.02 }}
            className="flex items-center gap-2"
          >
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm"
              style={{ background: 'var(--accent-yellow)', color: 'var(--text-primary)' }}
            >
              {brand.logoLetter}
            </div>
            <div className="hidden sm:block">
              <p className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                {brand.label}
              </p>
              <p className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                {brand.subtitle}
              </p>
            </div>
          </motion.div>

          {/* Nav */}
          <NavLinks role={user.role} current={current} />
        </div>

        <div className="flex items-center gap-3">
          {/* User */}
          <div className="hidden sm:flex items-center gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {user.name}
            </span>
            <RoleBadge role={user.role} />
          </div>

          <BrandSwitcher allowed={allowedBrands} />
          <ThemeToggle />
          <LogoutButton />
        </div>
      </div>
    </motion.div>
  )
}

function RoleBadge({ role }: { role: string }) {
  const styles: Record<string, { bg: string; color: string }> = {
    admin:    { bg: 'var(--accent-yellow)', color: 'var(--text-primary)' },
    uploader: { bg: 'var(--info-bg)', color: 'var(--info-text)' },
    graphic:  { bg: 'var(--accent-warm-tint)', color: 'var(--warning-text)' },
  }
  const { bg, color } = styles[role] ?? styles.uploader

  return (
    <span
      className="text-xs font-semibold px-2 py-0.5 rounded-full"
      style={{ background: bg, color }}
    >
      {role.charAt(0).toUpperCase() + role.slice(1)}
    </span>
  )
}
