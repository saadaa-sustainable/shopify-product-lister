'use client'

import { useState } from 'react'
import { Sheet } from '@/components/ui/Sheet'
import { Status } from '@/components/kit'
import CardFace from '@/components/giftcards/CardFace'
import { FACES, PROGRAM_STATUSES, SEND_AFTER, TRIGGERS, inr, slugify } from '@/lib/giftcards-format'
import type { GiftCardProgram } from '@/lib/lister-db'

/** Create / edit a gift card program (gift_card_programs) in a right-hand sheet. Saves via POST / PATCH
 *  /api/giftcards. The slug is fixed once created (orders and the nightly point at it). Moving a program
 *  to 'live' takes a second, explicit click: live programs send real cards. */

interface Draft {
  name: string; slug: string; status: string; card_value: string; validity_days: string; trigger_type: string
  min_order_value: string; trigger_product_gids: string; send_after: string; combine_with_offers: boolean
  notify_customer: boolean; note_prefix: string; face: string
}

const toDraft = (p?: GiftCardProgram | null): Draft => ({
  name: p?.name ?? '', slug: p?.slug ?? '', status: p?.status ?? 'draft', card_value: p ? String(p.card_value) : '500',
  validity_days: p ? (p.validity_days == null ? '' : String(p.validity_days)) : '60', trigger_type: p?.trigger_type ?? 'order_value',
  min_order_value: p?.min_order_value == null ? '' : String(p.min_order_value),
  trigger_product_gids: (p?.trigger_product_gids ?? []).map(g => g.split('/').pop()).join(', '),
  send_after: p?.send_after ?? 'delivered', combine_with_offers: p?.combine_with_offers ?? false, notify_customer: p?.notify_customer ?? true,
  note_prefix: p?.note_prefix ?? '', face: (p?.design as { face?: string } | null)?.face === 'cream' ? 'cream' : 'yellow',
})

export default function ProgramForm({ open, program, onClose, onSaved }: {
  open: boolean
  /** null = new program */
  program: GiftCardProgram | null
  onClose: () => void
  onSaved: () => void
}) {
  const [d, setD] = useState<Draft>(() => toDraft(program))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [confirmLive, setConfirmLive] = useState(false)
  const editing = !!program
  const goingLive = d.status === 'live' && program?.status !== 'live'
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setD(x => ({ ...x, [k]: v })); setErr(null); if (k === 'status') setConfirmLive(false) }
  const slug = editing ? d.slug : d.slug || slugify(d.name)
  const value = Number(d.card_value)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (goingLive && !confirmLive) { setConfirmLive(true); return }
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/giftcards', {
        method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...d, slug, design: { face: d.face }, confirm: goingLive && confirmLive }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`)
      onSaved()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally { setBusy(false) }
  }

  return (
    <Sheet open={open} onOpenChange={o => { if (!o) onClose() }} side="right" width={560} label={editing ? 'Edit gift card program' : 'New gift card program'}>
      <form onSubmit={save} className="gc-form">
        <div className="gc-form-head">
          <span className="flex min-w-0 flex-col gap-0.5"><span className="k-cap">{editing ? 'Edit program' : 'New program'}</span><h2 className="gc-h2 truncate">{d.name || 'Untitled program'}</h2></span>
          <button type="button" className="k-btn" onClick={onClose}>Close</button>
        </div>
        <div className="gc-form-body">
          <div className="gc-big !h-[190px]"><CardFace size={11} variant={d.face === 'cream' ? 'manual' : 'sagun'} value={value > 0 ? inr(value) : '₹—'} name={d.name || 'Program name'} code="•••• •••• ••••" validity={d.validity_days ? `${d.validity_days} days` : 'No expiry'} /></div>
          <div className="gc-fields">
            <label className="gc-fl gc-span"><span className="k-cap">Name</span>
              <input className="k-field" required maxLength={80} value={d.name} onChange={e => set('name', e.target.value)} placeholder="Diwali thank you" /></label>
            <label className="gc-fl"><span className="k-cap">Slug</span>
              <input className="k-field gc-mono" value={slug} disabled={editing} pattern="[a-z0-9_]+" onChange={e => set('slug', e.target.value)} title={editing ? 'Fixed once created' : 'From the name; lowercase, numbers and _'} /></label>
            <label className="gc-fl"><span className="k-cap">Status</span>
              <select className="k-field" value={d.status} onChange={e => set('status', e.target.value)}>
                {PROGRAM_STATUSES.map(s => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
              </select></label>
            <label className="gc-fl"><span className="k-cap">Card value (₹)</span>
              <input className="k-field" type="number" inputMode="decimal" min={1} step="0.01" required value={d.card_value} onChange={e => set('card_value', e.target.value)} /></label>
            <label className="gc-fl"><span className="k-cap">Valid for (days)</span>
              <input className="k-field" type="number" inputMode="numeric" min={1} step={1} value={d.validity_days} onChange={e => set('validity_days', e.target.value)} placeholder="Never expires" /></label>
            <label className="gc-fl"><span className="k-cap">Send a card when</span>
              <select className="k-field" value={d.trigger_type} onChange={e => set('trigger_type', e.target.value)}>
                {TRIGGERS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select></label>
            <label className="gc-fl"><span className="k-cap">Min order value (₹)</span>
              <input className="k-field" type="number" inputMode="decimal" min={0} step="0.01" value={d.min_order_value} onChange={e => set('min_order_value', e.target.value)} placeholder="Any" /></label>
            <label className="gc-fl gc-span"><span className="k-cap">Trigger product ids</span>
              <input className="k-field gc-mono" value={d.trigger_product_gids} onChange={e => set('trigger_product_gids', e.target.value)} placeholder="10331064959222, 10331009024246" /></label>
            <label className="gc-fl"><span className="k-cap">Send after</span>
              <select className="k-field" value={d.send_after} onChange={e => set('send_after', e.target.value)}>
                {SEND_AFTER.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select></label>
            <label className="gc-fl"><span className="k-cap">Card note prefix</span>
              <input className="k-field" maxLength={60} value={d.note_prefix} onChange={e => set('note_prefix', e.target.value)} placeholder={d.name || 'Same as the name'} /></label>
            <span className="gc-fl"><span className="k-cap">Card face</span>
              <span className="k-seg" role="radiogroup" aria-label="Card face">
                {FACES.map(f => <button key={f.id} type="button" role="radio" aria-checked={d.face === f.id} className={d.face === f.id ? 'on' : ''} onClick={() => set('face', f.id)}>{f.label}</button>)}
              </span></span>
            <span className="gc-fl gc-checks">
              <label className="gc-cb"><input type="checkbox" checked={d.combine_with_offers} onChange={e => set('combine_with_offers', e.target.checked)} /> Combines with other offers</label>
              <label className="gc-cb"><input type="checkbox" checked={d.notify_customer} onChange={e => set('notify_customer', e.target.checked)} /> Email the customer</label>
            </span>
          </div>
          {goingLive && confirmLive && <div role="alert"><Status tone="warn">Live programs send real gift cards from tonight’s run. Click “Confirm: go live” to save.</Status></div>}
          {err && <div role="alert"><Status tone="bad">{err}</Status></div>}
        </div>
        <div className="gc-form-foot">
          <button type="button" className="k-btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="k-btn k-btn--y" disabled={busy}>{busy ? 'Saving…' : goingLive && confirmLive ? 'Confirm: go live' : editing ? 'Save program' : 'Create program'}</button>
        </div>
      </form>
    </Sheet>
  )
}
