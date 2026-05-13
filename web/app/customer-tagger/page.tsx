'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import HelpTips from '@/components/ui/HelpTips'

const TAGGER_TIPS = [
  { icon: '🔍', text: 'Search customers by ID, email, name, tag, city, or state.' },
  { icon: '👤', text: 'Click a customer to view computed tags based on their order history.' },
  { icon: '🏷️', text: 'Static tags (ID, city) are set once. Dynamic tags (orders, spend) update with activity.' },
  { icon: '✅', text: 'Review tags before applying — only new tags are added to Shopify.' },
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

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08 }
  }
}

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' as const } }
}

export default function CustomerTaggerPage() {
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

  const groupIcons: Record<string, string> = {
    'IDENTITY': '🆔',
    'DEMOGRAPHICS': '📍',
    'ORDER METRICS': '📊',
    'SEGMENTS': '🎯',
    'PURCHASE PREFERENCES': '🛍️',
    'SIZE & FIT': '📐',
    'PAYMENT BEHAVIOR': '💳',
  }

  return (
    <div className="space-y-5">
      {/* How it Works */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-card overflow-hidden"
      >
        <motion.button
          onClick={() => setShowLogic(!showLogic)}
          className="w-full flex items-center justify-between px-3 sm:px-5 py-3 sm:py-4 text-left"
          whileTap={{ scale: 0.995 }}
          style={{ minHeight: 44 }}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-sm sm:text-lg">📋</span>
            <div>
              <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                How Tagging Works
              </p>
              <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)' }}>
                Logic & format
              </p>
            </div>
          </div>
          <motion.span
            animate={{ rotate: showLogic ? 180 : 0 }}
            transition={{ duration: 0.2 }}
            className="text-xs sm:text-sm"
            style={{ color: 'var(--text-tertiary)' }}
          >
            ▼
          </motion.span>
        </motion.button>

        <AnimatePresence>
          {showLogic && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="px-5 pb-5 border-t" style={{ borderColor: 'var(--border-soft)' }}>
                <div className="grid md:grid-cols-2 gap-5 mt-4">
                  <div className="card-muted">
                    <h4 className="font-semibold text-sm mb-2 flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
                      <span className="w-2 h-2 rounded-full" style={{ background: 'var(--text-tertiary)' }}></span>
                      Static Tags
                    </h4>
                    <ul className="text-xs space-y-1" style={{ color: 'var(--text-secondary)' }}>
                      <li>• customer_id, city, state, zone</li>
                      <li>• Set once, rarely change</li>
                    </ul>
                  </div>

                  <div className="card-muted">
                    <h4 className="font-semibold text-sm mb-2 flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
                      <span className="w-2 h-2 rounded-full" style={{ background: 'var(--accent-yellow)' }}></span>
                      Dynamic Tags
                    </h4>
                    <ul className="text-xs space-y-1" style={{ color: 'var(--text-secondary)' }}>
                      <li>• total_orders, total_spend, dormancy</li>
                      <li>• Update periodically with orders</li>
                    </ul>
                  </div>

                  <div className="md:col-span-2 card-muted">
                    <h4 className="font-semibold text-sm mb-2" style={{ color: 'var(--text-primary)' }}>
                      Tag Format
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      <span className="tag-success">total_orders - 5</span>
                      <span className="tag-success">zone - North</span>
                      <span className="tag-success">customer_type - Repeat</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Multi-Filter Search */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="glass-card p-3 sm:p-5"
      >
        <h2 className="font-semibold text-xs sm:text-base mb-2" style={{ color: 'var(--text-primary)' }}>
          Search Customers
        </h2>
        <div className="mb-3 sm:mb-4">
          <HelpTips tips={TAGGER_TIPS} label="How does this work?" />
        </div>

        <div className="space-y-2 sm:space-y-3">
          {filters.map((rule) => (
            <div key={rule.id} className="flex flex-col sm:flex-row gap-1.5 sm:gap-2">
              <div className="flex gap-1.5 sm:gap-2">
                <select
                  value={rule.field}
                  onChange={e => updateRule(rule.id, { field: e.target.value as CustomerFilterField })}
                  className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border-mid)', color: 'var(--text-primary)' }}
                >
                  {FIELDS.map(f => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>

                <select
                  value={rule.operator}
                  onChange={e => updateRule(rule.id, { operator: e.target.value as CustomerFilterOperator })}
                  className="flex-1 sm:flex-none px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border-mid)', color: 'var(--text-primary)' }}
                >
                  {OPERATORS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>

                {filters.length > 1 && (
                  <button
                    onClick={() => removeRule(rule.id)}
                    className="sm:hidden p-2 rounded-lg hover:opacity-80 transition"
                    style={{ color: 'var(--error-text)', background: 'var(--error-bg)' }}
                    title="Remove rule"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex gap-1.5 sm:gap-2 flex-1">
                <input
                  type="text"
                  value={rule.value}
                  onChange={e => updateRule(rule.id, { value: e.target.value })}
                  placeholder="Search..."
                  className="flex-1 px-2 sm:px-3 py-2 sm:py-2.5 rounded-lg border text-xs sm:text-sm"
                  style={{ background: 'var(--bg-primary)', borderColor: 'var(--border-mid)', color: 'var(--text-primary)' }}
                  onKeyDown={e => { if (e.key === 'Enter') searchCustomers() }}
                />

                {filters.length > 1 && (
                  <button
                    onClick={() => removeRule(rule.id)}
                    className="hidden sm:flex p-2.5 rounded-lg hover:opacity-80 transition items-center justify-center"
                    style={{ color: 'var(--error-text)' }}
                    title="Remove rule"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3 mt-3 sm:mt-4">
          <button onClick={addRule} className="text-xs sm:text-sm font-medium text-center sm:text-left" style={{ color: 'var(--accent-yellow)' }}>
            + Add Rule
          </button>
          <motion.button
            onClick={searchCustomers}
            disabled={loading}
            className="btn-primary w-full sm:w-auto px-4 sm:px-6 py-2.5 sm:py-2 text-xs sm:text-sm"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="w-3 h-3 sm:w-4 sm:h-4 border-2 border-current border-t-transparent rounded-full spin"></span>
                Searching
              </span>
            ) : 'Search'}
          </motion.button>
        </div>
      </motion.div>

      {/* Error */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="card px-5 py-4"
            style={{ background: 'var(--error-bg)', borderColor: 'transparent' }}
          >
            <p className="text-sm font-medium" style={{ color: 'var(--error-text)' }}>{error}</p>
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
            className="card px-5 py-4"
            style={{ background: 'var(--success-bg)', borderColor: 'transparent' }}
          >
            <p className="text-sm font-medium" style={{ color: 'var(--success-text)' }}>{success}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Customer List */}
      <AnimatePresence>
        {customers.length > 0 && !selectedCustomer && (
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            exit={{ opacity: 0 }}
            className="glass-card overflow-hidden"
          >
            <div className="px-3 sm:px-5 py-2 sm:py-3 border-b" style={{ borderColor: 'var(--border-soft)' }}>
              <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                Found {customers.length} customers
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2">
              {customers.map((c, idx) => (
                <motion.div
                  key={c.id}
                  variants={itemVariants}
                  onClick={() => computeProperties(c)}
                  className="px-3 sm:px-5 py-3 sm:py-4 flex justify-between items-center cursor-pointer border-b sm:border-r sm:last:border-r-0 last:border-b-0"
                  style={{ borderColor: 'var(--border-soft)' }}
                  whileHover={{ backgroundColor: 'var(--bg-ecru)' }}
                  whileTap={{ scale: 0.995 }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-xs sm:text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                      {c.firstName} {c.lastName}
                    </p>
                    <p className="text-[10px] sm:text-xs truncate" style={{ color: 'var(--text-tertiary)' }}>{c.email}</p>
                    <p className="text-[10px] sm:text-xs mt-0.5 sm:mt-1 truncate" style={{ color: 'var(--text-tertiary)' }}>
                      {c.ordersCount} orders · ₹{Math.round(parseFloat(c.totalSpent)).toLocaleString()}
                      {c.defaultAddress && ` · ${c.defaultAddress.city}`}
                    </p>
                  </div>
                  <span className="badge-yellow px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-xs flex-shrink-0 ml-2">
                    Compute →
                  </span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Computing */}
      <AnimatePresence>
        {computing && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="glass-card p-10 text-center"
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
              className="w-10 h-10 border-3 rounded-full mx-auto mb-4"
              style={{ borderColor: 'var(--border-mid)', borderTopColor: 'var(--accent-yellow)' }}
            />
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Computing properties...
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tag Preview */}
      <AnimatePresence>
        {tagPreview && selectedCustomer && !computing && (
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="space-y-3 sm:space-y-4"
          >
            {/* Customer Header */}
            <motion.div variants={itemVariants} className="glass-card p-3 sm:p-5">
              <div className="flex justify-between items-start mb-3 sm:mb-4">
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-lg font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {selectedCustomer.firstName} {selectedCustomer.lastName}
                  </h2>
                  <p className="text-xs sm:text-sm truncate" style={{ color: 'var(--text-secondary)' }}>{selectedCustomer.email}</p>
                </div>
                <motion.button
                  onClick={() => { setSelectedCustomer(null); setTagPreview(null) }}
                  className="btn-ghost text-[10px] sm:text-xs flex-shrink-0 ml-2"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  ← Back
                </motion.button>
              </div>

              {tagPreview.existingTags.length > 0 && (
                <div>
                  <p className="text-[10px] sm:text-xs font-medium mb-1.5 sm:mb-2" style={{ color: 'var(--text-tertiary)' }}>
                    Existing Tags ({tagPreview.existingTags.length})
                  </p>
                  <div className="flex flex-wrap gap-1 sm:gap-1.5">
                    {tagPreview.existingTags.slice(0, 10).map((tag) => (
                      <span key={tag} className="tag text-[10px] sm:text-xs">{tag}</span>
                    ))}
                    {tagPreview.existingTags.length > 10 && (
                      <span className="text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)' }}>
                        +{tagPreview.existingTags.length - 10} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </motion.div>

            {/* Property Groups */}
            {Object.entries(groupedProperties).map(([group, props], idx) => (
              <motion.div
                key={group}
                variants={itemVariants}
                className="glass-card overflow-hidden"
              >
                <div className="px-3 sm:px-5 py-2 sm:py-3 border-b flex items-center gap-1.5 sm:gap-2" style={{ borderColor: 'var(--border-soft)' }}>
                  <span className="text-sm sm:text-base">{groupIcons[group] || '📌'}</span>
                  <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>{group}</p>
                  <span className="ml-auto badge-yellow text-[10px] sm:text-xs">{props.length}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2">
                  {props.map((prop, i) => (
                    <div
                      key={prop.name}
                      className="px-3 sm:px-5 py-2 sm:py-3 flex justify-between items-center border-b sm:border-r sm:last:border-r-0 last:border-b-0"
                      style={{ borderColor: 'var(--border-soft)' }}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-xs sm:text-sm truncate" style={{ color: 'var(--text-primary)' }}>{prop.name}</p>
                        <p className="text-[10px] sm:text-xs truncate" style={{ color: 'var(--text-tertiary)' }}>{prop.source}</p>
                      </div>
                      <span className="tag-success text-[10px] sm:text-xs font-mono flex-shrink-0 ml-2">{prop.tag}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            ))}

            {/* Apply Tags */}
            <motion.div variants={itemVariants} className="glass-card p-3 sm:p-5">
              <div className="flex items-center justify-between mb-3 sm:mb-4">
                <div>
                  <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                    New Tags
                  </p>
                  <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)' }}>
                    {tagPreview.newTags.length} to add
                  </p>
                </div>
                {tagPreview.newTags.length > 0 && (
                  <motion.button
                    onClick={applyTags}
                    disabled={applying}
                    className="btn-primary px-3 sm:px-5 py-2 text-xs sm:text-sm"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {applying ? 'Applying...' : `Apply ${tagPreview.newTags.length}`}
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
                      className="tag-success text-[10px] sm:text-xs font-mono"
                    >
                      {tag}
                    </motion.span>
                  ))}
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-center py-3 sm:py-4" style={{ color: 'var(--text-tertiary)' }}>
                  All tags exist
                </p>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
