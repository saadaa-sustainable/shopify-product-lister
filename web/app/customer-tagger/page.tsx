'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { stagger } from '@/lib/motion'
import { Search, User, Tag as TagIcon, CheckCircle2, ArrowLeft, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import HelpTips from '@/components/ui/HelpTips'
import { useToast } from '@/components/ui/Toast'
import { HistoryButton } from '@/components/history/HistoryButton'
import { Glyph, IdChip, PageHero, Panel, StickyTabs, type GlyphKind } from '@/components/kit'

const TAGGER_TIPS = [
  { icon: <Search className="w-4 h-4" />, text: 'Search customers by ID, email, name, tag, city, or state.' },
  { icon: <User className="w-4 h-4" />, text: 'Click a customer to view computed tags based on their order history.' },
  { icon: <TagIcon className="w-4 h-4" />, text: 'Static tags (ID, city) are set once. Dynamic tags (orders, spend) update with activity.' },
  { icon: <CheckCircle2 className="w-4 h-4" />, text: 'Review tags before applying. Only new tags are added to Shopify.' },
]

type CustomerFilterField = 'customer_id' | 'email' | 'name' | 'tag' | 'city' | 'state'
type CustomerFilterOperator = 'contains' | 'equals' | 'not_contains'

interface FilterRule {
  id: string
  field: CustomerFilterField
  operator: CustomerFilterOperator
  value: string
}

const FIELDS: { value: CustomerFilterField; label: string }[] = [
  { value: 'customer_id', label: 'Customer ID' },
  { value: 'email', label: 'Email' },
  { value: 'name', label: 'Name' },
  { value: 'tag', label: 'Tag' },
  { value: 'city', label: 'City' },
  { value: 'state', label: 'State' },
]

const OPERATORS: { value: CustomerFilterOperator; label: string }[] = [
  { value: 'contains', label: 'contains' },
  { value: 'equals', label: 'equals' },
  { value: 'not_contains', label: 'does not contain' },
]

function genId() {
  return Math.random().toString(36).slice(2, 9)
}

interface Customer {
  id: string
  email: string
  firstName: string
  lastName: string
  ordersCount: number
  totalSpent: string
  tags: string[]
  defaultAddress?: {
    city: string
    province: string
    zip: string
  }
}

interface ComputedProperty {
  name: string
  value: string
  tag: string
  group: string
  source: string
}

interface TagPreview {
  customer: Customer
  properties: ComputedProperty[]
  newTags: string[]
  existingTags: string[]
}

/** The seven property groups compute-customer-tags returns, with their spec tone. */
const GROUP_TONE: Record<string, string> = {
  'IDENTITY': 'var(--k-tone-blue)',
  'DEMOGRAPHICS': 'var(--k-tone-violet)',
  'ORDER METRICS': 'var(--k-tone-amber)',
  'SEGMENTS': 'var(--k-tone-green)',
  'PURCHASE PREFERENCES': 'var(--k-rust)',
  'SIZE & FIT': 'var(--k-tone-teal)',
  'PAYMENT BEHAVIOR': 'var(--k-brown)',
}

const HOW: { glyph: GlyphKind; title: string; text: string }[] = [
  { glyph: 'people', title: 'Static', text: 'customer_id, city, zone — read once from the customer record.' },
  { glyph: 'calendar', title: 'Dynamic', text: 'Orders, spend and dormancy — recomputed from order history every time.' },
  { glyph: 'tag', title: 'Format', text: 'Every tag follows one naming format so Shopify filters stay predictable.' },
]

const initials = (c: Customer) => ((c.firstName?.[0] ?? '') + (c.lastName?.[0] ?? '')).toUpperCase() || (c.email?.[0] ?? '?').toUpperCase()
const spend = (c: Customer) => `₹${Math.round(parseFloat(c.totalSpent)).toLocaleString()}`

export default function CustomerTaggerPage() {
  const toast = useToast()

  const [filters, setFilters] = useState<FilterRule[]>([
    { id: genId(), field: 'email', operator: 'contains', value: '' },
  ])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [tagPreview, setTagPreview] = useState<TagPreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [computing, setComputing] = useState(false)
  const [applying, setApplying] = useState(false)
  const [searched, setSearched] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const addRule = () => {
    setFilters(f => [...f, { id: genId(), field: 'email', operator: 'contains', value: '' }])
  }

  const removeRule = (id: string) => {
    if (filters.length <= 1) return
    setFilters(f => f.filter(r => r.id !== id))
  }

  const updateRule = (id: string, updates: Partial<FilterRule>) => {
    setFilters(f => f.map(r => (r.id === id ? { ...r, ...updates } : r)))
  }

  const searchCustomers = async () => {
    const validFilters = filters.filter(f => f.value.trim())
    if (!validFilters.length) {
      toast.show('Add at least one filter with a value', { tone: 'error' })
      return
    }
    setLoading(true)
    setSearched(false)
    setCustomers([])
    setSelectedCustomer(null)
    setTagPreview(null)

    try {
      const res = await fetch('/api/shopify/search-customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filters: validFilters }),
      })
      const data = await res.json()
      if (data.error) toast.show(data.error, { tone: 'error' })
      else setCustomers(data.customers || [])
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Search failed', { tone: 'error' })
    } finally {
      setLoading(false)
      setSearched(true)
    }
  }

  const computeProperties = async (customer: Customer) => {
    setSelectedCustomer(customer)
    setComputing(true)
    setTagPreview(null)
    // Stacked layout: the overview sits under the list, so bring it into view.
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => document.getElementById('customer')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }

    try {
      const res = await fetch('/api/shopify/compute-customer-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId: customer.id }),
      })
      const data = await res.json()
      if (data.error) toast.show(data.error, { tone: 'error' })
      else setTagPreview(data)
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Compute failed', { tone: 'error' })
    } finally {
      setComputing(false)
    }
  }

  const applyTags = async () => {
    if (!tagPreview || !selectedCustomer) return
    setApplying(true)
    setConfirmOpen(false)

    try {
      const res = await fetch('/api/shopify/apply-customer-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: selectedCustomer.id,
          tags: tagPreview.newTags,
        }),
      })
      const data = await res.json()
      if (data.error) toast.show(data.error, { tone: 'error' })
      else {
        toast.show(`Applied ${data.tagsApplied} tags successfully`, { tone: 'success' })
        computeProperties(selectedCustomer)
      }
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Apply failed', { tone: 'error' })
    } finally {
      setApplying(false)
    }
  }

  const groupedProperties = tagPreview?.properties.reduce((acc, prop) => {
    if (!acc[prop.group]) acc[prop.group] = []
    acc[prop.group].push(prop)
    return acc
  }, {} as Record<string, ComputedProperty[]>) || {}

  const back = () => { setSelectedCustomer(null); setTagPreview(null) }

  return (
    <>
      <PageHero
        glyph="people"
        kicker="Customers · Tagging"
        title="Tag customers"
        text="Find a customer, compute their properties from order history, and apply only the tags they don't have yet — previewed before anything reaches Shopify."
        actions={<HistoryButton area="customer_tags" title="Customer Tagger history" />}
        art={<FlowArt />}
      />

      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3" aria-label="How tagging works">
        {HOW.map((h, i) => (
          <div key={h.title} className={`k-panel k-hl flex gap-3 !p-3 sm:!p-4 ${i === 2 ? 'col-span-2 sm:col-span-1' : ''}`}>
            <span className="k-chip hidden sm:inline-flex"><Glyph kind={h.glyph} size={22} /></span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="flex items-center gap-2 text-[14.5px] font-extrabold"><span className="sm:hidden"><Glyph kind={h.glyph} size={18} /></span>{h.title}</span>
              <span className="text-[13px] leading-[1.45] text-[var(--k-ink-3)]">{h.text}</span>
              {h.title === 'Format' && <span className="mt-1 flex flex-wrap gap-1.5"><IdChip>total_orders - 5</IdChip><IdChip>zone - North</IdChip></span>}
            </span>
          </div>
        ))}
      </section>

      <StickyTabs items={[{ id: 'find', label: 'Find a customer', count: customers.length || undefined }, { id: 'customer', label: 'Customer overview' }]} />

      <div className="flex flex-wrap items-start gap-[18px]">
        {/* ── Find ── */}
        <Panel id="find" glyph="search" title="Filter customers" sub="By ID, email, name, tag, city or state" className="min-w-0 flex-[1_1_320px] scroll-mt-16 lg:sticky lg:top-16">
          <div className="flex flex-col gap-2.5" role="group" aria-label="Filter rules">
            {filters.map(rule => (
              <div key={rule.id} className="flex flex-col gap-2 rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-cream-4)] p-2.5">
                <div className="flex gap-2">
                  <select value={rule.field} onChange={e => updateRule(rule.id, { field: e.target.value as CustomerFilterField })} aria-label="Filter field" className="k-field min-w-0 flex-1 !font-bold">
                    {FIELDS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                  <select value={rule.operator} onChange={e => updateRule(rule.id, { operator: e.target.value as CustomerFilterOperator })} aria-label="Filter operator" className="k-field min-w-0 flex-1">
                    {OPERATORS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  {filters.length > 1 && (
                    <button type="button" onClick={() => removeRule(rule.id)} aria-label="Remove rule" className="k-icon-btn !h-[42px] !w-[42px] text-[var(--k-rust)]">
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={rule.value}
                  onChange={e => updateRule(rule.id, { value: e.target.value })}
                  placeholder="Search…"
                  aria-label="Filter value"
                  className="k-field"
                  onKeyDown={e => { if (e.key === 'Enter') searchCustomers() }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <button type="button" onClick={addRule} className="k-btn !border-transparent !bg-transparent text-[var(--k-brown)]">+ Add rule</button>
            <button type="button" onClick={searchCustomers} disabled={loading} className="k-btn k-btn--y ml-auto">
              {loading ? <><Spinner size={14} /> Searching…</> : 'Search'}
            </button>
          </div>
          <HelpTips tips={TAGGER_TIPS} label="How does this work?" />

          {/* Results */}
          <AnimatePresence>
            {customers.length > 0 && (
              <motion.div variants={stagger.container} initial="hidden" animate="visible" exit={{ opacity: 0, transition: { duration: 0.15 } }} className="mt-3 flex flex-col gap-2">
                <span className="k-cap" style={{ fontVariantNumeric: 'tabular-nums' }}>{customers.length} customer{customers.length !== 1 ? 's' : ''} found</span>
                {customers.map(c => {
                  const on = selectedCustomer?.id === c.id
                  return (
                    <motion.button
                      key={c.id}
                      type="button"
                      variants={stagger.item}
                      onClick={() => computeProperties(c)}
                      aria-pressed={on}
                      className={`flex min-h-[44px] items-center gap-3 rounded-[14px] border p-3 text-left transition-colors ${on ? 'border-[var(--k-y-line)] bg-[var(--k-cream-3)] shadow-[0_0_0_3px_var(--k-halo)]' : 'border-[var(--k-line-2)] bg-[var(--k-cream-4)] hover:border-[var(--k-line-hover)]'}`}
                    >
                      <span className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[var(--k-inv)] text-[12px] font-extrabold text-[var(--k-y)]">{initials(c)}</span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-[13.5px] font-extrabold">{c.firstName} {c.lastName}</span>
                        <span className="truncate text-[12px] text-[var(--k-mute)]">{c.email}</span>
                        <span className="text-[12px] text-[var(--k-mute)]" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {c.ordersCount} orders · {spend(c)}{c.defaultAddress && ` · ${c.defaultAddress.city}`}
                        </span>
                      </span>
                      <span className="flex-none text-[12.5px] font-extrabold text-[var(--k-brown)]">Compute →</span>
                    </motion.button>
                  )
                })}
              </motion.div>
            )}
          </AnimatePresence>

          {searched && !loading && customers.length === 0 && (
            <div className="mt-3 rounded-[14px] border border-dashed border-[var(--k-hero-line)] bg-[var(--k-cream-4)]">
              <EmptyState icon={<Search className="w-7 h-7 mx-auto" />} title="No customers found" hint="Try a different filter or broaden your search." />
            </div>
          )}
        </Panel>

        {/* ── Overview ── */}
        <Panel
          id="customer"
          glyph="people"
          title={selectedCustomer ? `${selectedCustomer.firstName} ${selectedCustomer.lastName}` : 'Customer overview'}
          sub={selectedCustomer
            ? <>{selectedCustomer.email}{tagPreview && <> · Existing tags ({tagPreview.existingTags.length})</>}</>
            : 'Pick a customer on the left to compute their tags'}
          actions={selectedCustomer && <button type="button" onClick={back} className="k-btn !min-h-[36px] text-[12.5px]"><ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back</button>}
          className="min-w-0 flex-[999_1_460px] scroll-mt-16"
        >
          {!selectedCustomer && (
            <p className="k-ps m-0 rounded-[14px] border border-dashed border-[var(--k-hero-line)] bg-[var(--k-cream-4)] p-4 text-[13px]">
              Search, then tap a customer. Their seven property groups are computed from order history and the new tags show here before anything is written.
            </p>
          )}

          {computing && (
            <div className="flex flex-col items-center gap-3 py-8">
              <Spinner size={32} label="Computing customer properties" />
              <p className="k-ps m-0 text-[13px]" aria-live="polite" aria-atomic="true">Computing properties…</p>
            </div>
          )}

          {tagPreview && selectedCustomer && !computing && (
            <motion.div variants={stagger.container} initial="hidden" animate="visible" className="flex flex-col gap-3.5">
              {tagPreview.existingTags.length > 0 && (
                <motion.div variants={stagger.item} className="flex flex-wrap items-center gap-1.5">
                  {tagPreview.existingTags.slice(0, 10).map(tag => <IdChip key={tag}>{tag}</IdChip>)}
                  {tagPreview.existingTags.length > 10 && (
                    <span className="text-[12px] text-[var(--k-mute)]" style={{ fontVariantNumeric: 'tabular-nums' }}>+{tagPreview.existingTags.length - 10} more</span>
                  )}
                </motion.div>
              )}

              <div className="columns-2 gap-2.5 lg:columns-3">
                {Object.entries(groupedProperties).map(([group, props]) => (
                  <motion.div key={group} variants={stagger.item} className="mb-2.5 flex min-w-0 break-inside-avoid flex-col gap-2 rounded-[14px] border border-[var(--k-line-2)] bg-[var(--k-cream-4)] p-3">
                    <span className="flex items-center gap-[7px]">
                      <span className="h-2 w-2 flex-none rounded-full" style={{ background: GROUP_TONE[group] ?? 'var(--k-sand)' }} />
                      <span className="k-cap !text-[var(--k-ink-2)]">{group}</span>
                      <span className="ml-auto text-[11px] font-extrabold text-[var(--k-green)]" style={{ fontVariantNumeric: 'tabular-nums' }}>{props.length}</span>
                    </span>
                    {props.map(prop => (
                      <span key={prop.name} className="flex min-w-0 flex-col gap-1">
                        <span className="text-[12.5px] font-bold leading-tight [overflow-wrap:anywhere]">{prop.name}<span className="font-normal text-[var(--k-mute)]"> · {prop.source}</span></span>
                        <code className="k-id inline-block max-w-full self-start !whitespace-normal [overflow-wrap:anywhere]">{prop.tag}</code>
                      </span>
                    ))}
                  </motion.div>
                ))}
              </div>

              <motion.div variants={stagger.item} className="flex flex-col gap-2.5 border-t border-[var(--k-line-2)] pt-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="flex flex-col">
                    <span className="text-[14px] font-extrabold">New tags</span>
                    <span className="text-[12.5px] text-[var(--k-mute)]" style={{ fontVariantNumeric: 'tabular-nums' }}>{tagPreview.newTags.length} to add · previewed here before anything is written</span>
                  </span>
                  {tagPreview.newTags.length > 0 && (
                    <button type="button" className="k-btn k-btn--y ml-auto" onClick={() => setConfirmOpen(true)} disabled={applying} aria-label={`Apply ${tagPreview.newTags.length} new tags to Shopify`}>
                      {applying ? <><Spinner size={14} /> Applying…</> : `Apply ${tagPreview.newTags.length}`}
                    </button>
                  )}
                </div>
                {tagPreview.newTags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {tagPreview.newTags.map(tag => (
                      <motion.span key={tag} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.15, ease: 'easeOut' }}>
                        <code className="k-id !border-[#CFE0CA] !bg-[#ECF1E9] !text-[#2F5A2D]">{tag}</code>
                      </motion.span>
                    ))}
                  </div>
                ) : (
                  <EmptyState title="All tags already exist" hint="This customer is fully tagged. There is nothing new to add." />
                )}
                <p aria-live="polite" aria-atomic="true" className="sr-only">{applying ? 'Applying tags to Shopify, please wait…' : ''}</p>
              </motion.div>
            </motion.div>
          )}
        </Panel>
      </div>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Apply tags to Shopify?">
        <p className="text-sm mb-1" style={{ color: 'var(--text-secondary)' }}>
          This will add{' '}
          <strong style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>
            {tagPreview?.newTags.length ?? 0} tag{tagPreview?.newTags.length !== 1 ? 's' : ''}
          </strong>{' '}
          to{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {selectedCustomer?.firstName} {selectedCustomer?.lastName}
          </strong>{' '}
          on the live store. Only new tags are added.
        </p>
        <div className="flex flex-wrap gap-1.5 mt-3 mb-5">
          {tagPreview?.newTags.slice(0, 8).map(t => <IdChip key={t}>{t}</IdChip>)}
          {(tagPreview?.newTags.length ?? 0) > 8 && (
            <span className="text-xs" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
              +{(tagPreview?.newTags.length ?? 0) - 8} more
            </span>
          )}
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" size="md" onClick={() => setConfirmOpen(false)}>Cancel</Button>
          <Button variant="primary" size="md" onClick={applyTags} loading={applying}>{applying ? 'Applying…' : 'Confirm & Apply'}</Button>
        </div>
      </Modal>
    </>
  )
}

/** Hero diagram: order history feeds the seven property groups, which produce the new tags. */
function FlowArt() {
  return (
    <div
      role="img"
      aria-label="Order history feeds seven property groups, which produce the new tags"
      className="grid w-full items-center rounded-[18px] border border-dashed border-[var(--k-hero-line)] bg-[radial-gradient(120%_140%_at_50%_0%,var(--k-cream-3),var(--k-cream-4)_70%)] p-3 [grid-template-columns:64px_16px_minmax(0,1fr)_16px_58px] sm:p-4 sm:[grid-template-columns:92px_28px_minmax(0,1fr)_28px_80px]"
    >
      <span className="flex h-[52px] items-center justify-center rounded-[14px] border border-[var(--k-line)] bg-[var(--k-paper)] text-center text-[10px] font-extrabold leading-[1.3] tracking-[.08em] text-[var(--k-brown)]">ORDER<br />HISTORY</span>
      <span className="h-0 border-t-[1.5px] border-dotted border-[var(--k-sand)]" />
      <span className="flex min-w-0 flex-col gap-[5px]">
        {Object.entries(GROUP_TONE).map(([g, tone]) => (
          <span key={g} className="flex h-[22px] items-center gap-[7px] overflow-hidden whitespace-nowrap rounded-[11px] border border-[var(--k-line)] bg-[var(--k-paper)] px-2.5 text-[9.5px] font-extrabold tracking-[.06em] text-[var(--k-ink-2)]">
            <span className="h-[7px] w-[7px] flex-none rounded-full" style={{ background: tone }} />
            {g.replace('PURCHASE PREFERENCES', 'PURCHASE PREFS')}
          </span>
        ))}
      </span>
      <span className="h-0 border-t-[1.5px] border-dotted border-[var(--k-sand)]" />
      <span className="flex h-[52px] items-center justify-center rounded-[14px] border border-[#D9B113] bg-[#F0C61E] text-center text-[10px] font-extrabold leading-[1.3] tracking-[.08em] text-[#161513]">NEW<br />TAGS</span>
    </div>
  )
}
