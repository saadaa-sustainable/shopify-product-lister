'use client'

import { Suspense } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Backdrop } from '@/components/kit'
import { cdnImg } from '@/lib/cdn'
import { GoogleSignIn } from './GoogleSignIn'
import { PasswordSignIn } from './PasswordSignIn'

export interface LoginStats { products: string; collections: string; members: string; photos?: { src: string; alt: string }[] }

const EASE = [0.05, 0.7, 0.1, 1] as const

/** Split sign-in on the kit backdrop: brand, live counts and a straight row of real product
 *  photos on the left, one cream card on the right. The server decides which sign-in goes in
 *  the card because only it can see whether Google OAuth is configured. */
export function LoginFrame({ googleEnabled, stats }: { googleEnabled: boolean; stats: LoginStats }) {
  const reduce = useReducedMotion()
  const items = [
    { label: 'products', value: stats.products },
    { label: 'collections', value: stats.collections },
    { label: 'team members', value: stats.members },
  ]
  const photos = stats.photos ?? []

  return (
    <div className="k-root relative isolate flex min-h-dvh flex-wrap content-center items-stretch bg-[var(--k-bg)] font-[family-name:var(--k-font)]">
      <Backdrop />

      <section className="flex min-w-0 flex-[999_1_560px] flex-col justify-center gap-[26px] px-5 py-[26px] sm:px-14 sm:py-12">
        <span className="flex items-center gap-2.5">
          <span className="grid h-[38px] w-[38px] flex-none place-items-center overflow-hidden rounded-xl border border-[var(--k-line)] bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/saadaa-logo.png" alt="Saadaa logo" className="h-full w-full object-contain" />
          </span>
          <span className="text-[11px] font-extrabold uppercase tracking-[.16em] text-[var(--k-brown)]">Saadaa · Internal · Shopify Operations</span>
        </span>

        <div className="flex flex-wrap items-center gap-[30px]">
          <div className="flex flex-[1_1_300px] flex-col gap-3">
            <h1 className="k-h1 !text-[38px] !leading-none !tracking-[-.04em] sm:!text-[54px]">Product Lister</h1>
            <p className="m-0 max-w-[420px] text-[16px] leading-[1.55] text-[var(--k-ink-3)]">One place to list, price, launch and size every Saadaa product.</p>
            <div className="mt-2 flex flex-wrap gap-[26px]">
              {items.map(it => (
                <span key={it.label} className="flex flex-col gap-0.5">
                  <span className="text-[28px] font-extrabold tabular-nums leading-tight">{it.value}</span>
                  <span className="text-[12.5px] text-[var(--k-mute)]">{it.label}</span>
                </span>
              ))}
            </div>
          </div>

          {photos.length > 0 && (
            <ul className="m-0 flex flex-none list-none items-end gap-2 p-0" aria-label="Saadaa products">
              {photos.map((p, i) => (
                <motion.li key={p.src} initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE, delay: i * 0.09 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cdnImg(p.src, 84)} alt={p.alt} width={76} height={101}
                    className="block aspect-[3/4] h-auto w-[56px] rounded-2xl border-[3px] border-[var(--k-paper)] bg-[var(--k-paper)] object-contain shadow-[0_22px_34px_-20px_rgba(140,90,43,.65),0_1px_2px_rgba(44,36,32,.08)] sm:w-[84px]" />
                </motion.li>
              ))}
            </ul>
          )}
        </div>

        <span className="font-[family-name:var(--k-mono)] text-[11.5px] text-[var(--k-mute-2)]">Google sign-in · Shopify Admin API · Google Sheets</span>
      </section>

      <main id="main-content" className="flex min-w-0 flex-[1_1_420px] items-center justify-center px-4 pb-10 pt-2 sm:px-5 sm:py-8">
        <motion.div initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.12 }}
          className="flex w-full max-w-[380px] flex-col gap-3.5 rounded-[22px] border border-[var(--k-hero-line)] bg-[radial-gradient(120%_150%_at_0%_0%,var(--k-cream)_0%,var(--k-cream-2)_45%,var(--k-hero-end)_100%)] p-6 shadow-[var(--k-shadow-hero)] sm:p-[30px]">
          <span className="text-[11px] font-extrabold uppercase tracking-[.14em] text-[var(--k-brown)]">Sign in</span>
          <h2 className="k-pt !text-[28px] !font-extrabold !tracking-[-.02em]">Welcome back</h2>
          <p className="m-0 text-[14px] text-[var(--k-ink-3)]">
            Use your <code className="k-id">@saadaa.in</code> Google account.
          </p>

          {googleEnabled
            ? <Suspense fallback={<div className="h-[50px] animate-pulse rounded-[14px] bg-[var(--k-line-2)]" />}><GoogleSignIn /></Suspense>
            : <PasswordSignIn />}

          <div className="flex items-center justify-between gap-3 text-[12px] text-[var(--k-mute)]">
            <span>Google Workspace sign-in</span>
            <span>Access by invitation</span>
          </div>
        </motion.div>
      </main>
    </div>
  )
}
