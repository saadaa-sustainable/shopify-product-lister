'use client'

import { useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import { AlertTriangle } from 'lucide-react'
import { stagger, springPop } from '@/lib/motion'

/** What each failure code from /api/auth/google/callback means to a person. */
const ERRORS: Record<string, string> = {
  not_invited: 'That Google account isn\'t on the team list yet. Ask an admin to invite you.',
  deactivated: 'This account has been deactivated. Ask an admin if you think that\'s a mistake.',
  domain: 'Please use your work Google account.',
  cancelled: 'Sign-in was cancelled.',
  state: 'That sign-in link expired. Try again.',
  google: 'Google didn\'t complete the sign-in. Try again.',
  config: 'Google sign-in isn\'t set up on this deployment yet.',
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.9 1.5l2.6-2.6C16.9 3.1 14.7 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z" />
      <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.2-.2-1.7H12v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8v3.8c5.8 0 9.6-4.1 9.6-9.8z" opacity=".001" />
      <path fill="#FBBC05" d="M6 12c0-.7.1-1.3.3-1.9L3 7.6A10 10 0 0 0 2 12c0 1.6.4 3.1 1 4.4l3.3-2.5c-.2-.6-.3-1.2-.3-1.9z" />
      <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-3.3 0-6-2.7-6-6.1L3 16.4C4.6 19.7 8 22 12 22z" />
      <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.2-.2-1.7H12v3.9h5.5c-.3 1.4-1.2 2.5-2.4 3.2l3.2 2.5c1.9-1.8 3.3-4.4 3.3-7.9z" />
    </svg>
  )
}

/** The whole sign-in surface: one button. Access is decided by the team sheet, not by anything
 *  typed here, so there is nothing else to ask for. */
export function GoogleSignIn() {
  const params = useSearchParams()
  const error = params.get('error')
  const message = error ? (ERRORS[error] ?? 'Sign-in failed. Try again.') : null

  return (
    <motion.div variants={stagger.item} className="solid-card rounded-xl p-6 sm:p-8">
      <div role="alert" aria-live="assertive" aria-atomic="true">
        {message && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}
            className="mb-5 flex items-start gap-2 rounded-xl px-4 py-3 text-sm"
            style={{ background: error === 'config' ? 'var(--warning-bg)' : 'var(--error-bg)', color: error === 'config' ? 'var(--warning-text)' : 'var(--error-text)' }}>
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{message}</span>
          </motion.div>
        )}
      </div>

      <motion.a
        href="/api/auth/google"
        initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={springPop}
        className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] px-4 text-[15px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] transition-[transform,box-shadow,border-color] hover:border-[var(--border-mid)] hover:shadow-[var(--shadow-sm)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2">
        <GoogleMark /> Sign in with Google
      </motion.a>

      <p className="mt-4 text-center text-[12.5px] leading-relaxed text-[var(--text-tertiary)]">
        Use the Google account your invite was sent to. No password — access is tied to that account.
      </p>
    </motion.div>
  )
}
