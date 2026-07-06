'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import HelpTips from '@/components/ui/HelpTips'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import ProgressOverlay from '@/components/ui/ProgressOverlay'
import { spring, fadeUp, listItem, stagger } from '@/lib/motion'
import { useBrand } from '@/context/brand'
import {
  IconInfo,
  IconChevronDown,
  IconX,
  IconPlus,
  IconSearch,
  IconLoader,
  IconAlert,
  IconCheck,
  IconArrowRight,
  IconUsers,
  IconChart,
  IconTag,
  IconLayers,
  IconSettings,
  IconShield,
} from '@/components/ui/icons'

const TAGGER_TIPS = [
  { icon: '01', text: 'Search customers by ID, email, name, tag, city, or state.' },
  { icon: '02', text: 'Click a customer to view computed tags based on their order history.' },
  { icon: '03', text: 'Static tags (ID, city) are set once. Dynamic tags (orders, spend) update with activity.' },
  { icon: '04', text: 'Review tags before applying — only new tags are added to Shopify.' },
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

const GROUP_ICONS: Record<string, typeof IconTag> = {
  'IDENTITY': IconUsers,
  'DEMOGRAPHICS': IconInfo,
  'ORDER METRICS': IconChart,
  'SEGMENTS': IconLayers,
  'PURCHASE PREFERENCES': IconTag,
  'SIZE & FIT': IconSettings,
  'PAYMENT BEHAVIOR': IconShield,
}

function plural(n: number, word: string) {
  return n === 1 ? word : `${word}s`
}

export default function CustomerTaggerPage() {
  const brand = useBrand()
  const [filters, setFilters] = useState<FilterRule[]>([
    { id: genId(), field: 'email', operator: 'contains', value: '' },
  ])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [tagPreview, setTagPreview] = useState<TagPreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [computing, setComputing] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [showLogic, setShowLogic] = useState(false)
  const [searched, setSearched] = useState(false)
  // UI-only gates for the Shopify write (spec §7.1 / §7.2)
  const [confirmApply, setConfirmApply] = useState(false)
  const [applyStartedAt, setApplyStartedAt] = useState<number | null>(null)
  const [applyBatch, setApplyBatch] = useState<string[]>([])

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
      setError('Add at least one filter with a value')
      return
    }
    setLoading(true)
    setError('')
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
      if (data.error) setError(data.error)
      else setCustomers(data.customers || [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed')
    } finally {
      setLoading(false)
      setSearched(true)
    }
  }

  const computeProperties = async (customer: Customer) => {
    setSelectedCustomer(customer)
    setComputing(true)
    setError('')
    setTagPreview(null)

    try {
      const res = await fetch('/api/shopify/compute-customer-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId: customer.id }),
      })
      const data = await res.json()
      if (data.error) setError(data.error)
      else setTagPreview(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Compute failed')
    } finally {
      setComputing(false)
    }
  }

  const applyTags = async () => {
    if (!tagPreview || !selectedCustomer) return
    setApplying(true)
    setError('')
    setSuccess('')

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
      if (data.error) setError(data.error)
      else {
        setSuccess(`Applied ${data.tagsApplied} tags successfully`)
        computeProperties(selectedCustomer)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Apply failed')
    } finally {
      setApplying(false)
    }
  }

  const groupedProperties = tagPreview?.properties.reduce((acc, prop) => {
    if (!acc[prop.group]) acc[prop.group] = []
    acc[prop.group].push(prop)
    return acc
  }, {} as Record<string, ComputedProperty[]>) || {}

  const newTagCount = tagPreview?.newTags.length ?? 0
  const customerName = selectedCustomer
    ? `${selectedCustomer.firstName} ${selectedCustomer.lastName}`.trim()
    : ''
  const applyProgressTotal = Math.max(applyBatch.length, 1)

  return (
    <motion.div variants={stagger()} initial="hidden" animate="visible" className="space-y-5">
      {/* How it Works */}
      <motion.section variants={fadeUp} className="panel overflow-hidden">
        <motion.button
          onClick={() => setShowLogic(!showLogic)}
          className="w-full flex items-center justify-between px-3 sm:px-5 py-3 sm:py-4 text-left"
          whileTap={{ scale: 0.995 }}
          style={{ minHeight: 44 }}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="inline-flex shrink-0" style={{ color: 'var(--accent-text)' }}>
              <IconInfo size={16} />
            </span>
            <div>
              <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                How Tagging Works
              </p>
              <p className="microlabel">Logic &amp; format</p>
            </div>
          </div>
          <motion.span
            animate={{ rotate: showLogic ? 180 : 0 }}
            transition={{ duration: 0.2 }}
            className="inline-flex"
            style={{ color: 'var(--text-tertiary)' }}
          >
            <IconChevronDown size={14} />
          </motion.span>
        </motion.button>

        <AnimatePresence initial={false}>
          {showLogic && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <div className="px-3 sm:px-5 pb-3 sm:pb-5 border-t" style={{ borderColor: 'var(--border-soft)' }}>
                <div className="grid grid-cols-2 gap-2 sm:gap-4 mt-2 sm:mt-4">
                  <div className="card-muted p-2 sm:p-3">
                    <h4 className="font-semibold text-[10px] sm:text-sm mb-1 sm:mb-2 flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                      <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full" style={{ background: 'var(--text-tertiary)' }}></span>
                      Static
                    </h4>
                    <p className="mono-num text-[10px] sm:text-xs" style={{ color: 'var(--text-secondary)' }}>
                      customer_id, city, zone
                    </p>
                  </div>

                  <div className="card-muted p-2 sm:p-3">
                    <h4 className="font-semibold text-[10px] sm:text-sm mb-1 sm:mb-2 flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                      <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full" style={{ background: 'var(--accent)' }}></span>
                      Dynamic
                    </h4>
                    <p className="mono-num text-[10px] sm:text-xs" style={{ color: 'var(--text-secondary)' }}>
                      orders, spend, dormancy
                    </p>
                  </div>

                  <div className="col-span-2 card-muted p-2 sm:p-3">
                    <h4 className="microlabel mb-1 sm:mb-2">Format</h4>
                    <div className="flex flex-wrap gap-1 sm:gap-2">
                      <span className="tag">total_orders - 5</span>
                      <span className="tag">zone - North</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      {/* Multi-Filter Search */}
      <motion.section variants={fadeUp} className="panel panel-hud p-3 sm:p-5">
        <p className="microlabel mb-1">Customer search</p>
        <h2 className="font-display font-semibold text-xs sm:text-base mb-2" style={{ color: 'var(--text-primary)' }}>
          Search Customers
        </h2>
        <div className="mb-3 sm:mb-4">
          <HelpTips tips={TAGGER_TIPS} label="How does this work?" />
        </div>

        <div className="space-y-2 sm:space-y-3">
          {filters.map((rule) => (
            <div key={rule.id} className="flex flex-col sm:flex-row gap-1.5 sm:gap-2">
              <div className="flex gap-1.5 sm:gap-2">
                <div className="flex-1 sm:flex-none sm:w-40">
                  <select
                    value={rule.field}
                    onChange={e => updateRule(rule.id, { field: e.target.value as CustomerFilterField })}
                    className="input text-xs sm:text-sm"
                  >
                    {FIELDS.map(f => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </div>

                <div className="flex-1 sm:flex-none sm:w-44">
                  <select
                    value={rule.operator}
                    onChange={e => updateRule(rule.id, { operator: e.target.value as CustomerFilterOperator })}
                    className="input text-xs sm:text-sm"
                  >
                    {OPERATORS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>

                {filters.length > 1 && (
                  <button
                    onClick={() => removeRule(rule.id)}
                    className="sm:hidden btn-ghost shrink-0 inline-flex items-center justify-center"
                    style={{ color: 'var(--error-text)' }}
                    title="Remove rule"
                    aria-label="Remove rule"
                  >
                    <IconX size={14} />
                  </button>
                )}
              </div>

              <div className="flex gap-1.5 sm:gap-2 flex-1">
                <input
                  type="text"
                  value={rule.value}
                  onChange={e => updateRule(rule.id, { value: e.target.value })}
                  placeholder="Search..."
                  className="input flex-1 text-xs sm:text-sm"
                  onKeyDown={e => { if (e.key === 'Enter') searchCustomers() }}
                />

                {filters.length > 1 && (
                  <button
                    onClick={() => removeRule(rule.id)}
                    className="hidden sm:inline-flex btn-ghost shrink-0 items-center justify-center"
                    style={{ color: 'var(--error-text)' }}
                    title="Remove rule"
                    aria-label="Remove rule"
                  >
                    <IconX size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3 mt-3 sm:mt-4">
          <button
            onClick={addRule}
            className="btn-ghost text-xs sm:text-sm font-medium inline-flex items-center justify-center sm:justify-start gap-1.5"
            style={{ color: 'var(--accent-text)' }}
          >
            <IconPlus size={13} />
            Add Rule
          </button>
          <motion.button
            onClick={searchCustomers}
            disabled={loading}
            className="btn-primary w-full sm:w-auto text-xs sm:text-sm inline-flex items-center justify-center gap-2"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.97 }}
            transition={spring}
          >
            {loading ? (
              <>
                <span className="spin inline-flex"><IconLoader size={14} /></span>
                Searching
              </>
            ) : (
              <>
                <IconSearch size={14} />
                Search
              </>
            )}
          </motion.button>
        </div>
      </motion.section>

      {/* Error */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="tag-error rounded-lg px-4 py-3 flex items-center gap-2"
          >
            <IconAlert size={14} className="shrink-0" />
            <p className="text-sm font-medium">{error}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Success */}
      <AnimatePresence>
        {success && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="tag-success rounded-lg px-4 py-3 flex items-center gap-2"
          >
            <IconCheck size={14} className="shrink-0" />
            <p className="text-sm font-medium mono-num">{success}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Empty results */}
      <AnimatePresence>
        {searched && !loading && !error && customers.length === 0 && !selectedCustomer && (
          <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            exit={{ opacity: 0 }}
            className="panel p-8 sm:p-10 text-center"
          >
            <span className="inline-flex mb-3" style={{ color: 'var(--text-tertiary)' }}>
              <IconUsers size={22} />
            </span>
            <p className="microlabel mb-1">No customers found</p>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
              Try a broader value, a different field, or fewer rules.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Customer List */}
      <AnimatePresence>
        {customers.length > 0 && !selectedCustomer && (
          <motion.div
            variants={stagger(0.05)}
            initial="hidden"
            animate="visible"
            exit={{ opacity: 0 }}
            className="panel overflow-hidden"
          >
            <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b flex items-center justify-between gap-2" style={{ borderColor: 'var(--border-soft)' }}>
              <p className="microlabel">Search results</p>
              <span className="mono-num text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {customers.length} {plural(customers.length, 'customer')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2">
              {customers.map((c) => (
                <motion.div
                  key={c.id}
                  variants={listItem}
                  onClick={() => computeProperties(c)}
                  className="spotlight px-3 sm:px-5 py-3 sm:py-4 flex justify-between items-center cursor-pointer border-b sm:border-r sm:last:border-r-0 last:border-b-0"
                  style={{ borderColor: 'var(--border-soft)' }}
                  whileTap={{ scale: 0.995 }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-xs sm:text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                      {c.firstName} {c.lastName}
                    </p>
                    <p className="text-[10px] sm:text-xs truncate" style={{ color: 'var(--text-tertiary)' }}>{c.email}</p>
                    <p className="mono-num text-[10px] sm:text-xs mt-0.5 sm:mt-1 truncate" style={{ color: 'var(--text-tertiary)' }}>
                      {c.ordersCount} orders · ₹{Math.round(parseFloat(c.totalSpent)).toLocaleString()}
                      {c.defaultAddress && ` · ${c.defaultAddress.city}`}
                    </p>
                  </div>
                  <span
                    className="badge gap-1 flex-shrink-0 ml-2"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                  >
                    Compute <IconArrowRight size={11} />
                  </span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Computing — skeleton shaped like the preview layout */}
      <AnimatePresence>
        {computing && (
          <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            exit={{ opacity: 0 }}
            className="space-y-3 sm:space-y-4"
          >
            <div className="panel p-3 sm:p-5">
              <div className="skeleton h-5 w-40 mb-2" />
              <div className="skeleton h-3.5 w-56" />
            </div>
            <div className="panel overflow-hidden">
              <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b" style={{ borderColor: 'var(--border-soft)' }}>
                <div className="skeleton h-3.5 w-32" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2">
                {[0, 1, 2, 3].map(i => (
                  <div
                    key={i}
                    className="px-3 sm:px-5 py-3 space-y-2 border-b sm:border-r sm:last:border-r-0 last:border-b-0"
                    style={{ borderColor: 'var(--border-soft)' }}
                  >
                    <div className="skeleton h-3.5 w-3/5" />
                    <div className="skeleton h-3 w-2/5" />
                  </div>
                ))}
              </div>
            </div>
            <p className="mono-num text-xs flex items-center justify-center gap-2" style={{ color: 'var(--text-tertiary)' }}>
              <span className="spin inline-flex" style={{ color: 'var(--accent-text)' }}>
                <IconLoader size={12} />
              </span>
              Computing properties
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tag Preview */}
      <AnimatePresence>
        {tagPreview && selectedCustomer && !computing && (
          <motion.div
            variants={stagger(0.08)}
            initial="hidden"
            animate="visible"
            exit={{ opacity: 0 }}
            className="space-y-3 sm:space-y-4"
          >
            {/* Customer Header */}
            <motion.div variants={fadeUp} className="panel p-3 sm:p-5">
              <div className="flex justify-between items-start mb-3 sm:mb-4 gap-2">
                <div className="min-w-0 flex-1">
                  <p className="microlabel mb-0.5">Customer</p>
                  <h2 className="font-display text-sm sm:text-lg font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {selectedCustomer.firstName} {selectedCustomer.lastName}
                  </h2>
                  <p className="text-xs sm:text-sm truncate" style={{ color: 'var(--text-secondary)' }}>{selectedCustomer.email}</p>
                </div>
                <motion.button
                  onClick={() => { setSelectedCustomer(null); setTagPreview(null) }}
                  className="btn-ghost text-[10px] sm:text-xs inline-flex items-center gap-1.5 flex-shrink-0 ml-2"
                  whileTap={{ scale: 0.97 }}
                  transition={spring}
                >
                  <IconArrowRight size={12} className="rotate-180" />
                  Back
                </motion.button>
              </div>

              {tagPreview.existingTags.length > 0 && (
                <div>
                  <p className="microlabel mb-1.5 sm:mb-2">
                    Existing tags · {tagPreview.existingTags.length}
                  </p>
                  <div className="flex flex-wrap gap-1 sm:gap-1.5">
                    {tagPreview.existingTags.slice(0, 10).map((tag) => (
                      <span key={tag} className="tag">{tag}</span>
                    ))}
                    {tagPreview.existingTags.length > 10 && (
                      <span className="mono-num text-[10px] sm:text-xs self-center" style={{ color: 'var(--text-tertiary)' }}>
                        +{tagPreview.existingTags.length - 10} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </motion.div>

            {/* Property Groups */}
            {Object.entries(groupedProperties).map(([group, props]) => {
              const GroupIcon = GROUP_ICONS[group] ?? IconTag
              return (
                <motion.div
                  key={group}
                  variants={fadeUp}
                  className="panel overflow-hidden"
                >
                  <div className="px-3 sm:px-5 py-2 sm:py-3 border-b flex items-center gap-2" style={{ borderColor: 'var(--border-soft)' }}>
                    <span className="inline-flex shrink-0" style={{ color: 'var(--accent-text)' }}>
                      <GroupIcon size={14} />
                    </span>
                    <p className="microlabel" style={{ color: 'var(--text-mid)' }}>{group}</p>
                    <span
                      className="badge mono-num ml-auto"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                    >
                      {props.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2">
                    {props.map((prop) => (
                      <div
                        key={prop.name}
                        className="px-3 sm:px-5 py-2 sm:py-3 flex justify-between items-center border-b sm:border-r sm:last:border-r-0 last:border-b-0"
                        style={{ borderColor: 'var(--border-soft)' }}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-xs sm:text-sm truncate" style={{ color: 'var(--text-primary)' }}>{prop.name}</p>
                          <p className="text-[10px] sm:text-xs truncate" style={{ color: 'var(--text-tertiary)' }}>{prop.source}</p>
                        </div>
                        <span className="tag flex-shrink-0 ml-2">{prop.tag}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )
            })}

            {/* Apply Tags */}
            <motion.div variants={fadeUp} className="panel panel-hud p-3 sm:p-5">
              <div className="flex items-center justify-between gap-3 mb-3 sm:mb-4">
                <div>
                  <p className="microlabel mb-0.5">Shopify write</p>
                  <p className="font-display font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                    New Tags
                  </p>
                  <p className="mono-num text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)' }}>
                    {tagPreview.newTags.length} to add
                  </p>
                </div>
                {tagPreview.newTags.length > 0 && (
                  <motion.button
                    onClick={() => setConfirmApply(true)}
                    disabled={applying}
                    className="btn-primary text-xs sm:text-sm inline-flex items-center gap-2"
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.97 }}
                    transition={spring}
                  >
                    {applying ? (
                      <>
                        <span className="spin inline-flex"><IconLoader size={14} /></span>
                        Applying
                      </>
                    ) : (
                      <>
                        <IconTag size={14} />
                        Apply
                        <span className="mono-num">{tagPreview.newTags.length}</span>
                      </>
                    )}
                  </motion.button>
                )}
              </div>

              {tagPreview.newTags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                  {tagPreview.newTags.map((tag) => (
                    <motion.span
                      key={tag}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={spring}
                      className="tag"
                    >
                      {tag}
                    </motion.span>
                  ))}
                </div>
              ) : (
                <div className="text-center py-4 sm:py-6">
                  <span className="inline-flex mb-2" style={{ color: 'var(--success-text)' }}>
                    <IconCheck size={20} />
                  </span>
                  <p className="microlabel mb-1">All tags up to date</p>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Every computed tag already exists on this customer.
                  </p>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirmation gate — POST /api/shopify/apply-customer-tags (spec §7.1) */}
      <ConfirmDialog
        open={confirmApply}
        title={`Apply ${newTagCount} ${plural(newTagCount, 'tag')} to ${customerName || 'this customer'}?`}
        message={`This writes customer tags to the LIVE ${brand.label} store. Only new tags are added — existing tags stay untouched.`}
        details={[
          `1 customer · ${selectedCustomer?.email ?? ''}`,
          `${newTagCount} new ${plural(newTagCount, 'tag')} · ${tagPreview?.existingTags.length ?? 0} existing kept`,
          `Store: ${brand.storeDomain}`,
        ]}
        confirmLabel={`Apply ${newTagCount} ${plural(newTagCount, 'tag')}`}
        loading={applying}
        onConfirm={() => {
          setConfirmApply(false)
          setApplyBatch(tagPreview?.newTags ?? [])
          setApplyStartedAt(Date.now())
          applyTags()
        }}
        onCancel={() => setConfirmApply(false)}
      />

      {/* Live progress during the write (spec §7.2) */}
      <ProgressOverlay
        open={applying}
        title={`Applying ${applyBatch.length} ${plural(applyBatch.length, 'tag')}`}
        current={applying ? applyProgressTotal : 0}
        total={applyProgressTotal}
        phase={customerName
          ? `Writing ${applyBatch.length} ${plural(applyBatch.length, 'tag')} to ${customerName} — ${brand.storeDomain}`
          : `Writing ${applyBatch.length} ${plural(applyBatch.length, 'tag')} — ${brand.storeDomain}`}
        items={applyBatch.map((t, i) => ({ id: `tag-${i}-${t}`, label: t, status: 'active' as const }))}
        startedAt={applyStartedAt ?? undefined}
      />
    </motion.div>
  )
}
