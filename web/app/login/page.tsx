'use client'

import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { stagger, springPop } from '@/lib/motion'
import { AlertTriangle, Eye, EyeOff } from 'lucide-react'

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
        setError('Invalid email or password. Try again.')
        setLoading(false)
      }
    } catch {
      setError('Network error. Check your connection.')
      setLoading(false)
    }
  }

  return (
    <main id="main-content" className="min-h-dvh flex items-center justify-center px-4 py-12 app-canvas">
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
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={springPop}
            className="w-14 h-14 rounded-xl brand-gradient flex items-center justify-center text-xl font-bold font-display text-[var(--primary-foreground)] mx-auto mb-4"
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

        {/* Login card */}
        <motion.div
          variants={stagger.item}
          className="solid-card rounded-xl p-6 sm:p-8"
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
                    className="pr-14"
                    aria-describedby={error ? 'login-error' : undefined}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(v => !v)}
                    className="absolute right-1 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded transition-[transform,opacity] hover:opacity-70 active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                    style={{
                      color: 'var(--text-tertiary)',
                    }}
                    tabIndex={0}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                  >
                    {showPw
                      ? <EyeOff className="h-4 w-4" aria-hidden="true" />
                      : <Eye className="h-4 w-4" aria-hidden="true" />}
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
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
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
          Saadaa Lister. Private team access.
        </motion.p>
      </motion.div>
    </main>
  )
}
