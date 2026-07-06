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
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      className="header"
    >
      <div className="flex items-center justify-between px-4 md:px-6 py-3 max-w-[1280px] mx-auto">
        <div className="flex items-center gap-4">
          {/* Logo — squircle brand mark */}
          <motion.div whileHover={{ y: -1 }} className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-[10px] flex items-center justify-center font-display font-bold text-sm relative overflow-hidden"
              style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}
            >
              <span className="relative z-10">{brand.logoLetter}</span>
              <span
                className="absolute inset-0"
                style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.25), transparent 55%)' }}
              />
            </div>
            <div className="hidden sm:block">
              <p className="font-display font-semibold text-sm leading-tight" style={{ color: 'var(--text-primary)' }}>
                {brand.label}
              </p>
              <p className="microlabel">{brand.subtitle}</p>
            </div>
          </motion.div>

          {/* Nav */}
          <NavLinks role={user.role} current={current} />
        </div>

        <div className="flex items-center gap-2.5">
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
  const styles: Record<string, { bg: string; color: string; border: string }> = {
    admin:    { bg: 'var(--accent-soft)', color: 'var(--accent-text)', border: 'var(--accent-ring)' },
    uploader: { bg: 'var(--info-bg)', color: 'var(--info-text)', border: 'transparent' },
    graphic:  { bg: 'var(--warning-bg)', color: 'var(--warning-text)', border: 'transparent' },
  }
  const { bg, color, border } = styles[role] ?? styles.uploader

  return (
    <span className="badge" style={{ background: bg, color, border: `1px solid ${border}` }}>
      {role}
    </span>
  )
}
