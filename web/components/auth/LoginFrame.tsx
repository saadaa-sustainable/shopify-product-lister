'use client'

import { Suspense } from 'react'
import { motion } from 'framer-motion'
import { stagger, springPop } from '@/lib/motion'
import { GoogleSignIn } from './GoogleSignIn'
import { PasswordSignIn } from './PasswordSignIn'

/** Branding, entrance animation, and whichever sign-in the server says applies. The server
 *  decides because only it can see whether Google OAuth is configured. */
export function LoginFrame({ googleEnabled }: { googleEnabled: boolean }) {
  return (
    <main id="main-content" className="app-canvas flex min-h-dvh items-center justify-center px-4 py-12">
      <motion.div variants={stagger.container} initial="hidden" animate="visible" className="relative w-full max-w-sm">
        <motion.div variants={stagger.item} className="mb-8 text-center">
          <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={springPop}
            className="brand-gradient mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl font-display text-xl font-bold text-[var(--primary-foreground)]" aria-hidden="true">
            S
          </motion.div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl" style={{ color: 'var(--text-primary)' }}>
            Saadaa <span className="text-brand-gradient">Product Lister</span>
          </h1>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--text-tertiary)' }}>Private team workspace</p>
        </motion.div>

        {googleEnabled
          ? <Suspense fallback={null}><GoogleSignIn /></Suspense>
          : <PasswordSignIn />}

        <motion.p variants={stagger.item} className="mt-6 text-center text-xs" style={{ color: 'var(--text-tertiary)' }}>
          Access is by invitation. Contact an admin if you need to be added.
        </motion.p>
      </motion.div>
    </main>
  )
}
