'use client'

import { useState } from 'react'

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

export default function CustomerTaggerPage() {
  const [searchQuery, setSearchQuery] = useState('')
  const [customers, setCustomers] = useState<Customer[]>([])
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [tagPreview, setTagPreview] = useState<TagPreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [computing, setComputing] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [showLogic, setShowLogic] = useState(false)

  const searchCustomers = async () => {
    if (!searchQuery.trim()) return
    setLoading(true)
    setError('')
    setCustomers([])
    setSelectedCustomer(null)
    setTagPreview(null)

    try {
      const res = await fetch(`/api/shopify/search-customers?q=${encodeURIComponent(searchQuery)}`)
      const data = await res.json()
      if (data.error) {
        setError(data.error)
      } else {
        setCustomers(data.customers || [])
      }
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
      if (data.error) {
        setError(data.error)
      } else {
        setTagPreview(data)
      }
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
      if (data.error) {
        setError(data.error)
      } else {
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

  const groupColors: Record<string, string> = {
    'IDENTITY': '#6366f1',
    'DEMOGRAPHICS': '#8b5cf6',
    'ORDER METRICS': '#0ea5e9',
    'SEGMENTS': '#f59e0b',
    'PURCHASE PREFERENCES': '#10b981',
    'SIZE & FIT': '#ec4899',
    'PAYMENT BEHAVIOR': '#6366f1',
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Logic Explanation Card */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <button
          onClick={() => setShowLogic(!showLogic)}
          className="w-full flex items-center justify-between px-5 py-4 hover:bg-black/5 transition-colors"
        >
          <div className="flex items-center gap-3">
            <span className="text-xl">📋</span>
            <div className="text-left">
              <p className="font-semibold text-sm" style={{ color: 'var(--text)' }}>
                How Customer Tagging Works
              </p>
              <p className="text-xs" style={{ color: 'var(--text3)' }}>
                Logic explanation and dynamic tag behavior
              </p>
            </div>
          </div>
          <span style={{ color: 'var(--text3)' }}>{showLogic ? '▲' : '▼'}</span>
        </button>

        {showLogic && (
          <div className="px-5 pb-5 border-t" style={{ borderColor: 'var(--border)' }}>
            <div className="grid md:grid-cols-2 gap-6 mt-4">
              {/* Static vs Dynamic */}
              <div>
                <h4 className="font-semibold text-sm mb-3 flex items-center gap-2" style={{ color: 'var(--text)' }}>
                  <span className="w-2 h-2 rounded-full bg-gray-400"></span>
                  Static Tags (Set Once)
                </h4>
                <ul className="text-xs space-y-1.5" style={{ color: 'var(--text2)' }}>
                  <li>• <strong>customer_id</strong> — Shopify ID</li>
                  <li>• <strong>city, state, zone</strong> — From address</li>
                  <li>• <strong>gender, age_bucket</strong> — Demographics</li>
                </ul>
              </div>

              <div>
                <h4 className="font-semibold text-sm mb-3 flex items-center gap-2" style={{ color: 'var(--text)' }}>
                  <span className="w-2 h-2 rounded-full bg-orange-400"></span>
                  Dynamic Tags (Update Periodically)
                </h4>
                <ul className="text-xs space-y-1.5" style={{ color: 'var(--text2)' }}>
                  <li>• <strong>total_orders, total_spend</strong> — Changes with orders</li>
                  <li>• <strong>days_since_last_order</strong> — Updates daily</li>
                  <li>• <strong>dormancy_bucket</strong> — 0-30, 30-60, 60-90, 90+</li>
                  <li>• <strong>primary_purchase_category</strong> — Most purchased</li>
                </ul>
              </div>

              {/* Category Logic */}
              <div className="md:col-span-2">
                <h4 className="font-semibold text-sm mb-3 flex items-center gap-2" style={{ color: 'var(--text)' }}>
                  <span className="w-2 h-2 rounded-full bg-green-400"></span>
                  Category Counting Logic
                </h4>
                <div className="rounded-lg p-3" style={{ background: 'var(--bg)' }}>
                  <p className="text-xs mb-2" style={{ color: 'var(--text2)' }}>
                    Categories counted from <strong>product tags</strong> on ordered items:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {['Men Topwear', 'Men Bottomwear', 'Women Topwear', 'Women Bottomwear'].map(cat => (
                      <span
                        key={cat}
                        className="px-2 py-1 rounded text-xs font-medium"
                        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        {cat}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs mt-2" style={{ color: 'var(--text3)' }}>
                    Example: Customer ordered 5 items tagged "Men Topwear" → <code>men_topwear_purchased_Count - 5</code>
                  </p>
                </div>
              </div>

              {/* Tag Format */}
              <div className="md:col-span-2">
                <h4 className="font-semibold text-sm mb-3 flex items-center gap-2" style={{ color: 'var(--text)' }}>
                  <span className="w-2 h-2 rounded-full bg-blue-400"></span>
                  Tag Format
                </h4>
                <div className="flex flex-wrap gap-2">
                  <code className="px-2 py-1 rounded text-xs" style={{ background: '#dcfce7', color: '#166534' }}>
                    property_name - value
                  </code>
                  <span className="text-xs" style={{ color: 'var(--text3)' }}>→</span>
                  <code className="px-2 py-1 rounded text-xs" style={{ background: '#dcfce7', color: '#166534' }}>
                    total_orders - 5
                  </code>
                  <code className="px-2 py-1 rounded text-xs" style={{ background: '#dcfce7', color: '#166534' }}>
                    zone - North
                  </code>
                  <code className="px-2 py-1 rounded text-xs" style={{ background: '#dcfce7', color: '#166534' }}>
                    customer_type - Repeat
                  </code>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Search Card */}
      <div
        className="rounded-xl border p-5"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <h2 className="font-semibold mb-4" style={{ color: 'var(--text)' }}>Search Customer</h2>
        <div className="flex gap-3">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && searchCustomers()}
            placeholder="Search by email, name, or phone..."
            className="flex-1 px-4 py-2.5 rounded-lg border text-sm transition-all focus:ring-2 focus:ring-blue-500/20"
            style={{
              background: 'var(--bg)',
              borderColor: 'var(--border)',
              color: 'var(--text)',
            }}
          />
          <button
            onClick={searchCustomers}
            disabled={loading}
            className="px-6 py-2.5 rounded-lg font-medium text-sm transition-all disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'white' }}
          >
            {loading ? 'Searching...' : 'Search'}
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div
          className="rounded-xl border px-5 py-4"
          style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#dc2626' }}
        >
          <p className="text-sm font-medium">{error}</p>
        </div>
      )}

      {/* Success */}
      {success && (
        <div
          className="rounded-xl border px-5 py-4"
          style={{ background: '#f0fdf4', borderColor: '#bbf7d0', color: '#16a34a' }}
        >
          <p className="text-sm font-medium">{success}</p>
        </div>
      )}

      {/* Customer List */}
      {customers.length > 0 && !selectedCustomer && (
        <div
          className="rounded-xl border overflow-hidden"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <div className="px-5 py-3 border-b" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
            <p className="font-semibold text-sm" style={{ color: 'var(--text)' }}>
              Found {customers.length} customers
            </p>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {customers.map((c) => (
              <div
                key={c.id}
                onClick={() => computeProperties(c)}
                className="px-5 py-4 flex justify-between items-center cursor-pointer transition-colors hover:bg-black/5"
              >
                <div>
                  <p className="font-medium text-sm" style={{ color: 'var(--text)' }}>
                    {c.firstName} {c.lastName}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--text3)' }}>{c.email}</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--text3)' }}>
                    {c.ordersCount} orders · ₹{Math.round(parseFloat(c.totalSpent)).toLocaleString()}
                    {c.defaultAddress && ` · ${c.defaultAddress.city}`}
                  </p>
                </div>
                <span
                  className="px-3 py-1.5 rounded-lg text-xs font-medium"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  Compute Tags →
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Computing Loader */}
      {computing && (
        <div
          className="rounded-xl border p-8 text-center"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <div
            className="w-8 h-8 border-4 border-t-transparent rounded-full animate-spin mx-auto mb-4"
            style={{ borderColor: 'var(--accent)', borderTopColor: 'transparent' }}
          ></div>
          <p className="text-sm" style={{ color: 'var(--text2)' }}>
            Computing properties from order history...
          </p>
        </div>
      )}

      {/* Tag Preview */}
      {tagPreview && selectedCustomer && !computing && (
        <div className="space-y-4">
          {/* Customer Header */}
          <div
            className="rounded-xl border p-5"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex justify-between items-start mb-4">
              <div>
                <h2 className="text-lg font-bold" style={{ color: 'var(--text)' }}>
                  {selectedCustomer.firstName} {selectedCustomer.lastName}
                </h2>
                <p className="text-sm" style={{ color: 'var(--text3)' }}>{selectedCustomer.email}</p>
                <p className="text-xs mt-1" style={{ color: 'var(--text3)' }}>
                  ID: {selectedCustomer.id.replace('gid://shopify/Customer/', '')}
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedCustomer(null)
                  setTagPreview(null)
                }}
                className="text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
                style={{ background: 'var(--bg)', color: 'var(--text2)' }}
              >
                ← Back
              </button>
            </div>

            {tagPreview.existingTags.length > 0 && (
              <div>
                <p className="text-xs font-medium mb-2" style={{ color: 'var(--text3)' }}>
                  Existing Tags ({tagPreview.existingTags.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {tagPreview.existingTags.slice(0, 20).map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded text-xs"
                      style={{ background: 'var(--bg)', color: 'var(--text3)' }}
                    >
                      {tag}
                    </span>
                  ))}
                  {tagPreview.existingTags.length > 20 && (
                    <span className="text-xs" style={{ color: 'var(--text3)' }}>
                      +{tagPreview.existingTags.length - 20} more
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Computed Properties by Group */}
          {Object.entries(groupedProperties).map(([group, props]) => (
            <div
              key={group}
              className="rounded-xl border overflow-hidden"
              style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
            >
              <div
                className="px-5 py-3 border-b flex items-center gap-2"
                style={{ borderColor: 'var(--border)' }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: groupColors[group] || '#6b7280' }}
                ></span>
                <p className="font-semibold text-sm" style={{ color: 'var(--text)' }}>{group}</p>
                <span
                  className="ml-auto px-2 py-0.5 rounded-full text-xs"
                  style={{ background: 'var(--bg)', color: 'var(--text3)' }}
                >
                  {props.length}
                </span>
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {props.map((prop) => (
                  <div key={prop.name} className="px-5 py-3 flex justify-between items-center">
                    <div>
                      <p className="font-medium text-sm" style={{ color: 'var(--text)' }}>{prop.name}</p>
                      <p className="text-xs" style={{ color: 'var(--text3)' }}>{prop.source}</p>
                    </div>
                    <code
                      className="px-3 py-1 rounded text-xs font-medium"
                      style={{ background: '#dcfce7', color: '#166534' }}
                    >
                      {prop.tag}
                    </code>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Apply Tags */}
          <div
            className="rounded-xl border p-5"
            style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="font-semibold text-sm" style={{ color: 'var(--text)' }}>
                  New Tags to Apply
                </p>
                <p className="text-xs" style={{ color: 'var(--text3)' }}>
                  {tagPreview.newTags.length} tags will be added
                </p>
              </div>
              {tagPreview.newTags.length > 0 && (
                <button
                  onClick={applyTags}
                  disabled={applying}
                  className="px-5 py-2 rounded-lg font-medium text-sm transition-all disabled:opacity-50"
                  style={{ background: '#16a34a', color: 'white' }}
                >
                  {applying ? 'Applying...' : `Apply ${tagPreview.newTags.length} Tags`}
                </button>
              )}
            </div>

            {tagPreview.newTags.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {tagPreview.newTags.map((tag) => (
                  <code
                    key={tag}
                    className="px-2 py-1 rounded text-xs"
                    style={{ background: '#dcfce7', color: '#166534' }}
                  >
                    {tag}
                  </code>
                ))}
              </div>
            ) : (
              <p className="text-sm text-center py-4" style={{ color: 'var(--text3)' }}>
                All computed tags already exist on this customer
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
