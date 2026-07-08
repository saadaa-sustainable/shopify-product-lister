'use client'

import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { stagger, springPop } from '@/lib/motion'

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
    <div className="min-h-dvh flex items-center justify-center px-4 py-12 app-canvas">
      {/* Orchestrated entrance: one stagger container, children spring in */}
      <motion.div
        variants={stagger.container}
        initial="hidden"
        animate="visible"
        className="relative w-full max-w-sm"
      >
        {/* ── Branding ── */}
        <motion.div variants={stagger.item} className="text-center mb-8">
          <motion.div
            initial={{ opacity: 0, scale: 0.7, rotate: -8 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={springPop}
            className="w-14 h-14 rounded-2xl brand-gradient-animated flex items-center justify-center text-xl font-bold font-display text-[var(--primary-foreground)] mx-auto mb-4"
            style={{ boxShadow: 'var(--shadow-glow)' }}
            aria-hidden="true"
          >
            S
          </motion.div>
          <h1
            className="text-2xl sm:text-3xl font-bold font-display"
            style={{ color: 'var(--text-primary)' }}
          >
            Saadaa <span className="text-brand-gradient">Product Lister</span>
          </h1>
          <p className="text-sm mt-1.5" style={{ color: 'var(--text-tertiary)' }}>
            Sign in with your team account
          </p>
        </motion.div>

        {/* ── Login card — floating glass with gradient ring ── */}
        <motion.div
          variants={stagger.item}
          className="glass-card gradient-border rounded-2xl p-6 sm:p-8"
          style={{ boxShadow: 'var(--shadow-xl)' }}
        >
          <form onSubmit={handleSubmit} noValidate>
            <div className="space-y-5">
              {/* Email */}
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Email
                </label>
                <Input
                  id="login-email"
                  type="email"
                  name="email"
                  autoFocus
                  autoComplete="email"
                  placeholder="you@saadaa.in"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  invalid={!!error}
                  required
                  aria-describedby={error ? 'login-error' : undefined}
                />
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Password
                </label>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPw ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    placeholder="Enter password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    invalid={!!error}
                    required
                    className="pr-11"
                    aria-describedby={error ? 'login-error' : undefined}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 transition-[transform,opacity] hover:opacity-70 active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] rounded"
                    style={{
                      color: 'var(--text-tertiary)',
                      minWidth: 24,
                      minHeight: 24,
                    }}
                    tabIndex={0}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                  >
                    {showPw ? (
                      /* Eye-off icon */
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
                        <line x1="1" y1="1" x2="23" y2="23"/>
                      </svg>
                    ) : (
                      /* Eye icon */
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                        <circle cx="12" cy="12" r="3"/>
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {/* Error message — aria-live so screen readers announce it */}
              <div
                id="login-error"
                role="alert"
                aria-live="assertive"
                aria-atomic="true"
              >
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="flex items-center gap-2 text-sm rounded-xl px-4 py-3"
                    style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}
                  >
                    {/* Warning icon — not color alone */}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                      <line x1="12" y1="9" x2="12" y2="13"/>
                      <line x1="12" y1="17" x2="12.01" y2="17"/>
                    </svg>
                    {error}
                  </motion.div>
                )}
              </div>

              {/* Primary CTA */}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={loading}
                disabled={loading || !email || !password}
                className="w-full"
              >
                {loading ? 'Signing in…' : 'Sign in'}
              </Button>
            </div>
          </form>
        </motion.div>

        {/* Footer */}
        <motion.p
          variants={stagger.item}
          className="text-center text-xs mt-6"
          style={{ color: 'var(--text-tertiary)' }}
        >
          Saadaa · Private access only
        </motion.p>
      </motion.div>
    </div>
  )
}
