'use client'

import { useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { stagger } from '@/lib/motion'
import { ClipboardList, ChevronDown, X, Search, Fingerprint, MapPin, BarChart3, Target, ShoppingBag, Ruler, CreditCard, Pin, User, Tag as TagIcon, CheckCircle2 } from 'lucide-react'
import HelpTips from '@/components/ui/HelpTips'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Tag } from '@/components/ui/Tag'
import { Spinner } from '@/components/ui/Spinner'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'

const TAGGER_TIPS = [
  { icon: <Search className="w-4 h-4" />, text: 'Search customers by ID, email, name, tag, city, or state.' },
  { icon: <User className="w-4 h-4" />, text: 'Click a customer to view computed tags based on their order history.' },
  { icon: <TagIcon className="w-4 h-4" />, text: 'Static tags (ID, city) are set once. Dynamic tags (orders, spend) update with activity.' },
  { icon: <CheckCircle2 className="w-4 h-4" />, text: 'Review tags before applying — only new tags are added to Shopify.' },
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

const groupIcons: Record<string, ReactNode> = {
  'IDENTITY': <Fingerprint className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />,
  'DEMOGRAPHICS': <MapPin className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />,
  'ORDER METRICS': <BarChart3 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />,
  'SEGMENTS': <Target className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />,
  'PURCHASE PREFERENCES': <ShoppingBag className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />,
  'SIZE & FIT': <Ruler className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />,
  'PAYMENT BEHAVIOR': <CreditCard className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />,
}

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
  const [showLogic, setShowLogic] = useState(false)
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

  return (
    <div className="space-y-5">

      {/* How it Works — accordion */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="card overflow-hidden"
      >
        <button
          onClick={() => setShowLogic(!showLogic)}
          className="w-full flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 text-left"
          aria-expanded={showLogic}
          style={{ minHeight: 44 }}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            <ClipboardList className="w-4 h-4 sm:w-[18px] sm:h-[18px] flex-shrink-0" aria-hidden="true" style={{ color: 'var(--text-secondary)' }} />
            <div>
              <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                How Tagging Works
              </p>
              <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)' }}>
                Logic &amp; format
              </p>
            </div>
          </div>
          <motion.span
            animate={{ rotate: showLogic ? 180 : 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="flex items-center"
            aria-hidden="true"
            style={{ color: 'var(--text-tertiary)' }}
          >
            <ChevronDown className="w-4 h-4" />
          </motion.span>
        </button>

        <AnimatePresence initial={false}>
          {showLogic && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <div className="px-4 sm:px-5 pb-4 sm:pb-5 border-t" style={{ borderColor: 'var(--border-soft)' }}>
                <div className="grid grid-cols-2 gap-2 sm:gap-4 mt-3 sm:mt-4">
                  <div style={{ background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                    <h4 className="font-semibold text-[10px] sm:text-sm mb-1 sm:mb-2 flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                      <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full flex-shrink-0" style={{ background: 'var(--text-tertiary)' }} aria-hidden="true" />
                      Static
                    </h4>
                    <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text-secondary)' }}>
                      customer_id, city, zone
                    </p>
                  </div>

                  <div style={{ background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                    <h4 className="font-semibold text-[10px] sm:text-sm mb-1 sm:mb-2 flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                      <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full flex-shrink-0" style={{ background: 'var(--accent-yellow)' }} aria-hidden="true" />
                      Dynamic
                    </h4>
                    <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text-secondary)' }}>
                      orders, spend, dormancy
                    </p>
                  </div>

                  <div className="col-span-2" style={{ background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                    <h4 className="font-semibold text-[10px] sm:text-sm mb-1 sm:mb-2" style={{ color: 'var(--text-primary)' }}>
                      Format
                    </h4>
                    <div className="flex flex-wrap gap-1 sm:gap-2">
                      <Tag tone="success" className="text-[10px] sm:text-xs">total_orders - 5</Tag>
                      <Tag tone="success" className="text-[10px] sm:text-xs">zone - North</Tag>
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
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1], delay: 0.06 }}
        className="card p-4 sm:p-5"
      >
        <h2 className="font-semibold text-xs sm:text-base mb-2" style={{ color: 'var(--text-primary)' }}>
          Search Customers
        </h2>
        <div className="mb-3 sm:mb-4">
          <HelpTips tips={TAGGER_TIPS} label="How does this work?" />
        </div>

        <div className="space-y-2 sm:space-y-3" role="group" aria-label="Filter rules">
          {filters.map((rule) => (
            <div key={rule.id} className="flex flex-col sm:flex-row gap-1.5 sm:gap-2">
              <div className="flex gap-1.5 sm:gap-2">
                <div className="flex-1 sm:flex-none sm:w-40">
                  <Select
                    value={rule.field}
                    onChange={e => updateRule(rule.id, { field: e.target.value as CustomerFilterField })}
                    className="text-xs sm:text-sm"
                    aria-label="Filter field"
                  >
                    {FIELDS.map(f => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </Select>
                </div>

                <div className="flex-1 sm:flex-none sm:w-44">
                  <Select
                    value={rule.operator}
                    onChange={e => updateRule(rule.id, { operator: e.target.value as CustomerFilterOperator })}
                    className="text-xs sm:text-sm"
                    aria-label="Filter operator"
                  >
                    {OPERATORS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </Select>
                </div>

                {filters.length > 1 && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => removeRule(rule.id)}
                    className="sm:hidden"
                    aria-label="Remove rule"
                  >
                    <X className="w-4 h-4" />
                  </Button>
                )}
              </div>

              <div className="flex gap-1.5 sm:gap-2 flex-1">
                <Input
                  type="text"
                  value={rule.value}
                  onChange={e => updateRule(rule.id, { value: e.target.value })}
                  placeholder="Search..."
                  className="flex-1 text-xs sm:text-sm"
                  aria-label="Filter value"
                  onKeyDown={e => { if (e.key === 'Enter') searchCustomers() }}
                />

                {filters.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeRule(rule.id)}
                    className="hidden sm:flex"
                    aria-label="Remove rule"
                    style={{ color: 'var(--error-text)' }}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 sm:gap-3 mt-3 sm:mt-4">
          <button
            onClick={addRule}
            className="text-xs sm:text-sm font-semibold text-center sm:text-left"
            style={{ color: 'var(--accent-yellow)', minHeight: 36 }}
          >
            + Add Rule
          </button>
          <Button
            variant="primary"
            size="md"
            onClick={searchCustomers}
            loading={loading}
            className="w-full sm:w-auto"
          >
            {loading ? 'Searching…' : 'Search'}
          </Button>
        </div>
      </motion.div>

      {/* Customer List — staggered entrance */}
      <AnimatePresence>
        {customers.length > 0 && !selectedCustomer && (
          <motion.div
            variants={stagger.container}
            initial="hidden"
            animate="visible"
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            className="card overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-2 sm:py-3 border-b" style={{ borderColor: 'var(--border-soft)' }}>
              <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                {customers.length} customer{customers.length !== 1 ? 's' : ''} found
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2">
              {customers.map((c) => (
                <motion.button
                  key={c.id}
                  variants={stagger.item}
                  onClick={() => computeProperties(c)}
                  className="px-4 sm:px-5 py-3 sm:py-4 flex justify-between items-center text-left border-b sm:border-r sm:last:border-r-0 last:border-b-0 transition-colors"
                  style={{ borderColor: 'var(--border-soft)', minHeight: 44 }}
                  whileHover={{ backgroundColor: 'var(--bg-ecru)' }}
                  whileTap={{ scale: 0.995 }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-xs sm:text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                      {c.firstName} {c.lastName}
                    </p>
                    <p className="text-[10px] sm:text-xs truncate" style={{ color: 'var(--text-tertiary)' }}>
                      {c.email}
                    </p>
                    <p className="text-[10px] sm:text-xs mt-0.5 sm:mt-1 truncate" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                      {c.ordersCount} orders · ₹{Math.round(parseFloat(c.totalSpent)).toLocaleString()}
                      {c.defaultAddress && ` · ${c.defaultAddress.city}`}
                    </p>
                  </div>
                  <Tag tone="default" className="text-[10px] sm:text-xs flex-shrink-0 ml-3">
                    Compute →
                  </Tag>
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Empty state after search with no results */}
      <AnimatePresence>
        {searched && !loading && customers.length === 0 && !selectedCustomer && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="card"
          >
            <EmptyState
              icon={<Search className="w-7 h-7 mx-auto" />}
              title="No customers found"
              hint="Try a different filter or broaden your search."
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Computing spinner */}
      <AnimatePresence>
        {computing && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="card p-10 flex flex-col items-center gap-4"
          >
            <Spinner size={32} label="Computing customer properties" />
            <p
              className="text-sm"
              style={{ color: 'var(--text-secondary)' }}
              aria-live="polite"
              aria-atomic="true"
            >
              Computing properties…
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tag Preview */}
      <AnimatePresence>
        {tagPreview && selectedCustomer && !computing && (
          <motion.div
            variants={stagger.container}
            initial="hidden"
            animate="visible"
            className="space-y-3 sm:space-y-4"
          >
            {/* Customer Header */}
            <motion.div variants={stagger.item} className="card p-4 sm:p-5">
              <div className="flex justify-between items-start mb-3 sm:mb-4">
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm sm:text-lg font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {selectedCustomer.firstName} {selectedCustomer.lastName}
                  </h2>
                  <p className="text-xs sm:text-sm truncate" style={{ color: 'var(--text-secondary)' }}>
                    {selectedCustomer.email}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => { setSelectedCustomer(null); setTagPreview(null) }}
                  className="flex-shrink-0 ml-2"
                >
                  ← Back
                </Button>
              </div>

              {tagPreview.existingTags.length > 0 && (
                <div>
                  <p className="text-[10px] sm:text-xs font-medium mb-1.5 sm:mb-2" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                    Existing Tags ({tagPreview.existingTags.length})
                  </p>
                  <div className="flex flex-wrap gap-1 sm:gap-1.5">
                    {tagPreview.existingTags.slice(0, 10).map((tag) => (
                      <Tag key={tag} tone="default" className="text-[10px] sm:text-xs">{tag}</Tag>
                    ))}
                    {tagPreview.existingTags.length > 10 && (
                      <span className="text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                        +{tagPreview.existingTags.length - 10} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </motion.div>

            {/* Property Groups */}
            {Object.entries(groupedProperties).map(([group, props]) => (
              <motion.div
                key={group}
                variants={stagger.item}
                className="card overflow-hidden"
              >
                <div className="px-4 sm:px-5 py-2 sm:py-3 border-b flex items-center gap-1.5 sm:gap-2" style={{ borderColor: 'var(--border-soft)' }}>
                  <span className="flex items-center" aria-hidden="true" style={{ color: 'var(--text-secondary)' }}>{groupIcons[group] || <Pin className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />}</span>
                  <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>{group}</p>
                  <span
                    className="ml-auto badge-yellow text-[10px] sm:text-xs"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {props.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2">
                  {props.map((prop) => (
                    <div
                      key={prop.name}
                      className="px-4 sm:px-5 py-2 sm:py-3 flex justify-between items-center border-b sm:border-r sm:last:border-r-0 last:border-b-0"
                      style={{ borderColor: 'var(--border-soft)' }}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-xs sm:text-sm truncate" style={{ color: 'var(--text-primary)' }}>{prop.name}</p>
                        <p className="text-[10px] sm:text-xs truncate" style={{ color: 'var(--text-tertiary)' }}>{prop.source}</p>
                      </div>
                      <Tag tone="success" className="text-[10px] sm:text-xs font-mono flex-shrink-0 ml-2">{prop.tag}</Tag>
                    </div>
                  ))}
                </div>
              </motion.div>
            ))}

            {/* Apply Tags */}
            <motion.div variants={stagger.item} className="card p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3 sm:mb-4">
                <div>
                  <p className="font-semibold text-xs sm:text-sm" style={{ color: 'var(--text-primary)' }}>
                    New Tags
                  </p>
                  <p className="text-[10px] sm:text-xs" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
                    {tagPreview.newTags.length} to add
                  </p>
                </div>
                {tagPreview.newTags.length > 0 && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setConfirmOpen(true)}
                    loading={applying}
                    aria-label={`Apply ${tagPreview.newTags.length} new tags to Shopify`}
                  >
                    {applying ? 'Applying…' : `Apply ${tagPreview.newTags.length}`}
                  </Button>
                )}
              </div>

              {tagPreview.newTags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                  {tagPreview.newTags.map((tag) => (
                    <motion.span
                      key={tag}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.15, ease: 'easeOut' }}
                    >
                      <Tag tone="success" className="text-[10px] sm:text-xs font-mono">{tag}</Tag>
                    </motion.span>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="All tags already exist"
                  hint="This customer is fully tagged — nothing new to add."
                />
              )}

              {/* aria-live region for apply progress */}
              <p
                aria-live="polite"
                aria-atomic="true"
                className="sr-only"
              >
                {applying ? 'Applying tags to Shopify, please wait…' : ''}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Apply Confirm Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Apply tags to Shopify?"
      >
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
          {tagPreview?.newTags.slice(0, 8).map(t => (
            <Tag key={t} tone="success" className="text-xs font-mono">{t}</Tag>
          ))}
          {(tagPreview?.newTags.length ?? 0) > 8 && (
            <span className="text-xs" style={{ color: 'var(--text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
              +{(tagPreview?.newTags.length ?? 0) - 8} more
            </span>
          )}
        </div>
        <div className="flex justify-end gap-3">
          <Button variant="ghost" size="md" onClick={() => setConfirmOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="md" onClick={applyTags} loading={applying}>
            {applying ? 'Applying…' : 'Confirm & Apply'}
          </Button>
        </div>
      </Modal>

    </div>
  )
}
