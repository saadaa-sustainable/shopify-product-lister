'use client'

import { useState } from 'react'
import { walletLimit } from '@/lib/wallet-rules'
import { useWalletMe } from './me'
import { api, Confirm, Failed, initials, inr, useLoad } from './shared'

// ── Team (lead and admin) ─────────────────────────────────────────────────────────────────────────

interface Person { name: string; email: string; role: string; status: string }
const ROLE_NAME: Record<string, string> = { wallet: 'Store credit', wallet_lead: 'Store credit lead' }
const ROLE_CAN: Record<string, string> = { wallet: 'up to ₹500 a credit', wallet_lead: 'up to ₹2,000 a credit, sheets, team' }
const LIMITS = [['wallet', 'Store credit'], ['wallet_lead', 'Store credit lead'], ['admin', 'Admin']]

export default function Team() {
  const me = useWalletMe()
  const { data, error, load } = useLoad<{ members: Person[] }>('/api/wallet/team')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState('wallet')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null)
  const [removing, setRemoving] = useState<Person | null>(null)
  const [adding, setAdding] = useState(false)
  const address = email.trim().toLowerCase()
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
  const problem = (e: unknown) => setMsg({ bad: true, text: e instanceof Error ? e.message : String(e) })

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true); setMsg(null)
    try {
      const r = await api<{ mailed: boolean }>('/api/wallet/team', { email: address, name, role })
      setMsg({ bad: false, text: r.mailed ? `${address} is added and has the invite email.` : `${address} is added, but the invite email did not go. Tell them to sign in with Google.` })
      setEmail(''); setName('')
      await load()
    } catch (err) { problem(err) } finally { setBusy(false) }
  }
  async function remove() {
    setBusy(true); setMsg(null)
    try {
      await api('/api/wallet/team', { email: removing!.email }, 'DELETE')
      setMsg({ bad: false, text: `${removing!.email} no longer has access.` })
      await load()
    } catch (err) { problem(err) } finally { setBusy(false); setRemoving(null) }
  }
  const mayRemove = (p: Person) => p.email !== me.email && (me.role === 'admin' || (p.role === 'wallet' && p.status !== 'deactivated'))
  return (
    <div className="wl-work2">
      <section className="k-panel wl-panel">
        <div className="wl-ph">
          <h2>{data ? `${data.members.length} ${data.members.length === 1 ? 'person' : 'people'} on the team` : 'Store credit team'}</h2>
          <button type="button" className="k-btn k-btn--k" aria-expanded={adding} onClick={() => { setAdding(a => !a); setMsg(null) }}>{adding ? 'Close' : 'Add a person'}</button>
        </div>
        {adding && <form onSubmit={add} className="wl-addbox">
          <label className="wl-field" style={{ flex: '2 1 240px' }}><span className="wl-lbl">Work email</span><input className="wl-in" type="email" autoFocus value={email} onChange={e => setEmail(e.target.value)} placeholder="name@saadaa.in" autoComplete="off" /></label>
          <label className="wl-field" style={{ flex: '1 1 180px' }}><span className="wl-lbl">Name · optional</span><input className="wl-in" value={name} onChange={e => setName(e.target.value)} autoComplete="off" /></label>
          {me.role === 'admin' && <label className="wl-field" style={{ flex: '1 1 180px' }}><span className="wl-lbl">Role</span><select className="wl-in" value={role} onChange={e => setRole(e.target.value)}>{Object.entries(ROLE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
          <button type="submit" className="k-btn k-btn--y" disabled={!valid || busy}>{busy && !removing ? 'Adding…' : 'Add'}</button>
          {address && !valid && <span className="wl-mute" style={{ flexBasis: '100%' }}>Type the full email address.</span>}
        </form>}
        {msg && <div className={`wl-note ${msg.bad ? 'bad' : 'good'}`} role="status"><span>{msg.text}</span></div>}
        {error ? <Failed error={error} retry={load} /> : !data ? <div className="wl-skel" /> : !data.members.length ? <p className="wl-empty">No store credit team yet. Add the first person above.</p> : (
          <div className="wl-tbl wl-t-team">
            <div className="wl-th"><span>Person</span><span>Role</span><span className="r">Access</span></div>
            {data.members.map(p => (
              <div key={p.email} className="wl-tr">
                <span className="c1">
                  <span className="k-avatar wl-ava wl-d" aria-hidden>{initials(p.name)}</span>
                  <span className="wl-who"><b>{p.name}{p.email === me.email ? ' (you)' : ''}</b><span>{p.email}</span><span className="wl-p">{ROLE_NAME[p.role] ?? p.role}</span>{p.status === 'deactivated' && <span className="bad">Deactivated</span>}</span>
                </span>
                <span className="wl-d"><span className="wl-pill">{ROLE_NAME[p.role] ?? p.role}</span></span>
                <span className="r">{mayRemove(p) ? <button type="button" className="k-btn" onClick={() => setRemoving(p)} disabled={busy}>Remove</button> : <span className="wl-mute">{p.email === me.email ? 'This is you' : 'Admin only'}</span>}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <aside className="k-panel wl-panel">
        <div className="wl-ph"><h2>Limit per credit</h2></div>
        {LIMITS.map(([k, label]) => <div key={k} className="wl-row2"><span className="wl-who"><b>{label}</b>{ROLE_CAN[k] && <span>{ROLE_CAN[k].split(', ').slice(1).join(', ') || 'no sheets, no team'}</span>}</span><b className="num">{inr(walletLimit(k))}</b></div>)}
      </aside>
      {removing && <Confirm title={`Remove ${removing.name}?`} text={`${removing.email} loses access to Wallet. Lines they made stay in the ledger.`}
        yes="Yes, remove" busyText="Removing…" busy={busy} onYes={remove} onNo={() => setRemoving(null)} />}
    </div>
  )
}
