'use client'

import { Suspense } from 'react'
import { motion } from 'framer-motion'
import { GoogleSignIn } from './GoogleSignIn'
import { PasswordSignIn } from './PasswordSignIn'

export interface LoginStats { products: string; collections: string; members: string }

const DOTS = { backgroundImage: 'radial-gradient(rgba(255,255,255,0.35) 1px, transparent 1px)', backgroundSize: '24px 24px' }
const DOTS_LIGHT = { backgroundImage: 'radial-gradient(rgba(0,0,0,0.04) 1px, transparent 1px)', backgroundSize: '24px 24px' }

/** Split-screen sign-in, same shape as the Creator Hub and DAM login pages: dark brand panel
 *  with live counts on the left, one white card on the right. The server decides which sign-in
 *  goes in the card because only it can see whether Google OAuth is configured. */
export function LoginFrame({ googleEnabled, stats }: { googleEnabled: boolean; stats: LoginStats }) {
  const items = [
    { label: 'Products', value: stats.products },
    { label: 'Collections', value: stats.collections },
    { label: 'Team', value: stats.members },
  ]
  return (
    <div className="grid min-h-dvh grid-cols-1 bg-[var(--bg-base)] lg:grid-cols-2">
      <motion.aside initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }}
        className="relative overflow-hidden bg-[#0E0C0A] text-white">
        <div className="absolute inset-0 opacity-[0.18]" style={DOTS} aria-hidden="true" />
        <div className="relative flex h-full min-h-[320px] flex-col justify-between p-8 lg:min-h-[420px] lg:p-12">
          <header className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center overflow-hidden rounded-md bg-white shadow-[0_0_0_4px_rgba(255,255,255,0.14)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/saadaa-logo.png" alt="Saadaa logo" className="h-full w-full object-contain" />
            </span>
            <span className="text-[0.72rem] font-semibold uppercase tracking-[0.18em] text-white/55">Saadaa · Internal</span>
          </header>

          <div className="my-8 max-w-md space-y-5 lg:space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/10 px-3 py-1 text-[0.7rem] font-bold uppercase tracking-[0.16em] text-[var(--brand-primary)]">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--brand-primary)] shadow-[0_0_8px_var(--brand-primary)]" />
              Shopify Operations
            </span>
            <h1 className="font-display text-5xl font-bold leading-[0.95] tracking-tight lg:text-7xl">Product Lister</h1>
            <p className="max-w-sm text-base leading-relaxed text-white/65 lg:text-lg">One place to list, price, launch, and size every Saadaa product.</p>
          </div>

          <footer className="space-y-6">
            <div className="grid max-w-md grid-cols-3 gap-3">
              {items.map(it => (
                <div key={it.label} className="rounded-md border border-white/10 bg-white/[0.03] px-3.5 py-3 backdrop-blur-sm">
                  <div className="text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-white/45">{it.label}</div>
                  <div className="mt-1 font-display text-2xl font-bold tabular-nums text-white">{it.value}</div>
                </div>
              ))}
            </div>
            <p className="text-[0.7rem] font-medium tracking-wide text-white/40">Google OAuth · Shopify Admin API · Google Sheets</p>
          </footer>
        </div>
      </motion.aside>

      <main id="main-content" className="relative grid place-items-center px-6 py-12 lg:px-12">
        <div className="pointer-events-none absolute inset-0 opacity-50" style={DOTS_LIGHT} aria-hidden="true" />
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.12 }}
          className="relative w-full max-w-md space-y-6 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-white)] p-8 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.18)] lg:p-10">
          <div className="space-y-1">
            <p className="text-[0.7rem] font-bold uppercase tracking-[0.16em] text-[var(--text-tertiary)]">Sign in</p>
            <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-[var(--text-primary)]">Welcome back</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Use your <span className="rounded-sm bg-[var(--bg-muted)] px-1.5 py-0.5 font-mono text-[0.82rem] text-[var(--text-primary)]">@saadaa.in</span> Google account.
            </p>
          </div>

          {googleEnabled
            ? <Suspense fallback={<div className="h-12 animate-pulse rounded-md bg-[var(--bg-muted)]" />}><GoogleSignIn /></Suspense>
            : <PasswordSignIn />}

          <div className="flex items-center justify-between border-t border-[var(--border-soft)] pt-4 text-[0.72rem] text-[var(--text-tertiary)]">
            <span>SSO via Google Workspace</span>
            <span>Access by invitation</span>
          </div>
        </motion.div>
      </main>
    </div>
  )
}
