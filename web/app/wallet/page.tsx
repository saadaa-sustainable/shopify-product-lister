'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { walletLimit } from '@/lib/wallet-rules'
import { useWalletMe } from './me'
import { custParam, type Dir, type Go, inr, tabsFor } from './shared'
import Desk from './desk'
import CustomerView, { type Sent } from './customer'
import { Customers, History, LineDrawer } from './records'
import Bulk from './bulk'
import Team from './team'

/** Store credit (nav: Wallet). Tabs (?tab=): overview = Give credit · bulk = Sheet · customers · ledger = History · team.
 *  ?customer=<id> is the customer page with the credit slip and passbook; ?line=<id> opens one line over whatever is
 *  under it, so a half-filled slip stays. Data: /api/wallet, /api/wallet/bulk, /api/wallet/team. Every add or deduct is
 *  reviewed on the slip and then confirmed in a popup. */
export default function WalletPage() {
  return <Suspense fallback={<div className="wl"><div className="wl-skel" /></div>}><WalletScreen /></Suspense>
}

function WalletScreen() {
  const router = useRouter(), pathname = usePathname(), params = useSearchParams()
  const me = useWalletMe()
  const tabParam = params.get('tab') ?? 'overview'
  const customer = params.get('customer'), line = Number(params.get('line')) || 0
  const tab = tabsFor(me.role).some(t => t.id === tabParam) ? tabParam : 'overview'
  // A correction from a line opens the customer's slip fresh, pointed the other way.
  const [preset, setPreset] = useState<{ id: string; dir: Dir; n: number } | null>(null)
  // The last add/deduct request whose answer never came. It lives here, above the slip, so that looking at the
  // passbook, a line or the search and coming back to the same entry still sends the same key.
  const sent = useRef<Sent | null>(null)
  // One URL write per move, so tab/customer/line never race each other.
  const go: Go = useCallback((to, push = true) => {
    const q = new URLSearchParams()
    if (to.tab && to.tab !== 'overview') q.set('tab', to.tab)
    if (to.customer) q.set('customer', custParam(to.customer))
    if (to.line) q.set('line', String(to.line))
    const url = q.size ? `${pathname}?${q}` : pathname
    if (push) router.push(url, { scroll: false }); else router.replace(url, { scroll: false })
  }, [pathname, router])
  const here = { tab, customer: customer ?? undefined }
  // From a page, a line opens over it; every other move goes where it says.
  const open: Go = (to, push) => go(to.line ? { ...here, line: to.line } : to, push)
  const active = customer ? 'overview' : tab
  const fix = preset && customer === preset.id ? preset : null
  // the tabs slide on a phone: keep the open one in view
  const nav = useRef<HTMLElement>(null)
  useEffect(() => { const on = nav.current?.querySelector<HTMLElement>('.on'); if (on) nav.current!.scrollLeft = on.offsetLeft - 16 }, [active])

  return (
    <div className="wl">
      <header className="wl-head">
        <span className="k-kick">Customers · Store credit</span>
        <h1 className="k-h1">Store credit<span className="k-count">Up to {inr(walletLimit(me.role))} a credit</span></h1>
      </header>
      <nav ref={nav} className="k-tabs" aria-label="Wallet pages">
        {tabsFor(me.role).map(t => <button key={t.id} type="button" className={`k-tab${active === t.id ? ' on' : ''}`} aria-current={active === t.id ? 'page' : undefined} onClick={() => { setPreset(null); go({ tab: t.id }) }}>{t.label}</button>)}
      </nav>
      <div className="wl-body">
        {customer ? <CustomerView key={`${customer}:${fix?.n ?? 0}`} id={customer} dir={fix?.dir} sent={sent} go={open} />
          : tab === 'customers' ? <Customers go={open} />
          : tab === 'ledger' ? <History go={open} />
          : tab === 'bulk' ? <Bulk go={open} />
          : tab === 'team' ? <Team />
          : <Desk go={open} />}
      </div>
      {line > 0 && <LineDrawer key={line} id={line} onClose={() => go(here, false)} go={go}
        onCorrect={(gid, dir) => { const id = custParam(gid); setPreset(p => ({ id, dir, n: (p?.n ?? 0) + 1 })); go({ customer: id }) }} />}
    </div>
  )
}
