'use client'

import { useSearchParams } from 'next/navigation'

/** What each failure code from /api/auth/google/callback means to a person. */
const ERRORS: Record<string, string> = {
  not_invited: 'That Google account isn\'t on the team list yet. Ask an admin to invite you.',
  deactivated: 'This account has been deactivated. Ask an admin if you think that\'s a mistake.',
  domain: 'Please use your @saadaa.in Google account.',
  cancelled: 'Sign-in was cancelled.',
  state: 'That sign-in link expired. Try again.',
  google: 'Google didn\'t complete the sign-in. Try again.',
  config: 'Google sign-in isn\'t set up on this deployment yet.',
}

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.79 2.72v2.26h2.9c1.7-1.57 2.69-3.88 2.69-6.62Z" fill="#4285F4" />
      <path d="M9 18c2.43 0 4.47-.81 5.96-2.18l-2.9-2.26c-.81.54-1.84.86-3.06.86-2.35 0-4.34-1.59-5.05-3.71H.96v2.34A9 9 0 0 0 9 18Z" fill="#34A853" />
      <path d="M3.95 10.71A5.41 5.41 0 0 1 3.65 9c0-.6.1-1.17.3-1.71V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l2.99-2.34Z" fill="#FBBC05" />
      <path d="M9 3.58c1.32 0 2.51.46 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l2.99 2.34C4.66 5.17 6.65 3.58 9 3.58Z" fill="#EA4335" />
    </svg>
  )
}

/** The whole sign-in surface: one button. Access is decided by the team sheet, not by anything
 *  typed here, so there is nothing else to ask for. */
export function GoogleSignIn() {
  const params = useSearchParams()
  const error = params.get('error')
  const message = error ? (ERRORS[error] ?? 'Sign-in failed. Try again.') : null
  const warn = error === 'config'

  return (
    <div className="space-y-3">
      <div role="alert" aria-live="assertive" aria-atomic="true">
        {message && (
          <div className="rounded-md border px-3 py-2 text-[0.78rem]"
            style={{ background: warn ? 'var(--warning-bg)' : 'var(--error-bg)', borderColor: warn ? 'var(--warning-border)' : 'var(--error-bg)', color: warn ? 'var(--warning-text)' : 'var(--error-text)' }}>
            {message}
          </div>
        )}
      </div>
      <a href="/api/auth/google"
        className="inline-flex w-full items-center justify-center gap-3 rounded-md border border-[var(--border-primary)] bg-[var(--bg-white)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-page-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-2">
        <GoogleGlyph /><span>Continue with Google</span>
      </a>
    </div>
  )
}
