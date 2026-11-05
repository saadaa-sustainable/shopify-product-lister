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
    <svg width="14" height="14" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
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
    <div className="flex flex-col gap-3">
      <div role="alert" aria-live="assertive" aria-atomic="true">
        {message && (
          <div className="rounded-[14px] border px-3 py-2.5 text-[13px] leading-snug"
            style={{ background: warn ? 'var(--k-cream-3)' : 'color-mix(in srgb, var(--k-rust) 10%, var(--k-paper))', borderColor: warn ? 'var(--k-hero-line)' : 'color-mix(in srgb, var(--k-rust) 35%, transparent)', color: warn ? 'var(--k-brown)' : 'var(--k-rust)' }}>
            {message}
          </div>
        )}
      </div>
      <a href="/api/auth/google"
        className="inline-flex min-h-[50px] w-full items-center justify-center gap-2.5 rounded-[14px] border border-[var(--k-inv)] bg-[var(--k-inv)] px-4 text-[15px] font-semibold text-[var(--k-inv-fg)] no-underline transition-shadow hover:text-[var(--k-inv-fg)] hover:shadow-[0_10px_24px_-12px_rgba(22,21,19,.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--k-y-line)] focus-visible:ring-offset-2">
        <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-white"><GoogleGlyph /></span><span>Continue with Google</span>
      </a>
    </div>
  )
}
