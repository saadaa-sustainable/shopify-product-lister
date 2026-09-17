'use client'

import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { AlertTriangle, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { stagger } from '@/lib/motion'

/** Retired sign-in, kept only for a deployment where Google OAuth is not configured yet — the
 *  server renders this instead of the Google button in that one case, so nobody is locked out
 *  between the two. Once GOOGLE_OAUTH_CLIENT_ID/SECRET are set this is never shown. */
export function PasswordSignIn() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
      if (res.ok) { const data = await res.json(); router.push(data.redirect ?? '/dashboard'); router.refresh() }
      else { setError((await res.json().catch(() => ({}))).error || 'Invalid email or password.'); setLoading(false) }
    } catch { setError('Network error. Check your connection.'); setLoading(false) }
  }

  return (
    <motion.div variants={stagger.item} className="solid-card rounded-xl p-6 sm:p-8">
      <div className="mb-5 rounded-xl px-4 py-3 text-[12.5px] leading-relaxed" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
        Google sign-in isn&rsquo;t configured on this deployment yet, so the old password sign-in is showing.
        Set <code>GOOGLE_OAUTH_CLIENT_ID</code> and <code>GOOGLE_OAUTH_CLIENT_SECRET</code> to switch.
      </div>
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>Email</label>
          <Input id="login-email" type="email" name="email" autoFocus autoComplete="email" placeholder="you@saadaa.in"
            value={email} onChange={e => setEmail(e.target.value)} invalid={!!error} required />
        </div>
        <div>
          <label htmlFor="login-password" className="mb-1.5 block text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>Password</label>
          <div className="relative">
            <Input id="login-password" type={showPw ? 'text' : 'password'} name="password" autoComplete="current-password" placeholder="Enter password"
              value={password} onChange={e => setPassword(e.target.value)} invalid={!!error} required className="pr-14" />
            <button type="button" onClick={() => setShowPw(v => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}
              className="absolute right-1 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded hover:opacity-70" style={{ color: 'var(--text-tertiary)' }}>
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div role="alert" aria-live="assertive">
          {error && (
            <div className="flex items-center gap-2 rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--error-bg)', color: 'var(--error-text)' }}>
              <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
            </div>
          )}
        </div>
        <Button type="submit" variant="primary" size="lg" loading={loading} disabled={loading || !email || !password} className="w-full">
          {loading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </motion.div>
  )
}
