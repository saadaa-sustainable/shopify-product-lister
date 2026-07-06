'use client'

import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { fadeUp, stagger, springSnappy } from '@/lib/motion'
import { IconLayers, IconAlert, IconLoader, IconArrowRight } from '@/components/ui/icons'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      if (res.ok) {
        const data = await res.json()
        router.push(data.redirect ?? '/dashboard')
        router.refresh()
      } else {
        setError('Invalid email or password — try again')
        setLoading(false)
      }
    } catch {
      setError('Network error — check your connection')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center px-4">
      <motion.div
        variants={stagger(0.08)}
        initial="hidden"
        animate="visible"
        className="relative w-full max-w-sm"
      >
        {/* Branding — brand-neutral graphite mark (multi-brand login) */}
        <motion.div variants={fadeUp} className="text-center mb-8">
          <div
            className="w-14 h-14 rounded-xl flex items-center justify-center mx-auto mb-4"
            style={{
              background: 'var(--text-primary)',
              color: 'var(--bg-base)',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <IconLayers size={26} />
          </div>
          <p className="microlabel mb-1.5">Ops console</p>
          <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>
            Product Lister
          </h1>
          <p className="text-sm mt-1.5" style={{ color: 'var(--text-tertiary)' }}>
            Sign in with your team account
          </p>
        </motion.div>

        {/* Login card */}
        <motion.div variants={fadeUp} className="panel panel-hud p-6">
          <motion.form
            variants={stagger(0.05)}
            onSubmit={handleSubmit}
            className="space-y-4"
          >
            <motion.div variants={fadeUp}>
              <label className="microlabel block mb-2">Email</label>
              <input
                type="email"
                autoFocus
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input"
                required
              />
            </motion.div>

            <motion.div variants={fadeUp}>
              <label className="microlabel block mb-2">Password</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="input pr-14"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  className="microlabel absolute right-3 top-1/2 -translate-y-1/2 transition-opacity hover:opacity-70 cursor-pointer"
                  tabIndex={-1}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw ? 'Hide' : 'Show'}
                </button>
              </div>
            </motion.div>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={springSnappy}
                  role="alert"
                  className="tag tag-error w-full justify-start gap-2 px-3 py-2"
                >
                  <IconAlert size={14} className="shrink-0" />
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              variants={fadeUp}
              type="submit"
              disabled={loading || !email || !password}
              whileHover={{ y: loading ? 0 : -2 }}
              whileTap={{ scale: loading ? 1 : 0.97 }}
              transition={springSnappy}
              className="btn-primary w-full flex items-center justify-center gap-2"
              style={{
                background: 'var(--text-primary)',
                color: 'var(--bg-base)',
                boxShadow: 'var(--shadow-md)',
              }}
            >
              {loading ? (
                <>
                  <span className="spin inline-flex"><IconLoader size={16} /></span>
                  Signing in…
                </>
              ) : (
                <>
                  Sign in
                  <IconArrowRight size={16} />
                </>
              )}
            </motion.button>
          </motion.form>
        </motion.div>

        <motion.p variants={fadeUp} className="microlabel text-center mt-6">
          Private access only
        </motion.p>
      </motion.div>
    </div>
  )
}
