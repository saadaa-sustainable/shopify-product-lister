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
        setSuccess(`Applied ${data.tagsApplied} tags to ${selectedCustomer.firstName} ${selectedCustomer.lastName}`)
        // Refresh preview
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

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Customer Tagger</h1>

      {/* Search */}
      <div className="bg-white rounded-lg shadow p-4 mb-6">
        <div className="flex gap-3">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && searchCustomers()}
            placeholder="Search by email, name, or phone..."
            className="flex-1 px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
          <button
            onClick={searchCustomers}
            disabled={loading}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Searching...' : 'Search'}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-6">
          {error}
        </div>
      )}

      {success && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg mb-6">
          {success}
        </div>
      )}

      {/* Customer List */}
      {customers.length > 0 && !selectedCustomer && (
        <div className="bg-white rounded-lg shadow mb-6">
          <div className="p-4 border-b bg-gray-50">
            <h2 className="font-semibold">Found {customers.length} customers</h2>
          </div>
          <div className="divide-y">
            {customers.map((c) => (
              <div
                key={c.id}
                className="p-4 hover:bg-gray-50 cursor-pointer flex justify-between items-center"
                onClick={() => computeProperties(c)}
              >
                <div>
                  <div className="font-medium">{c.firstName} {c.lastName}</div>
                  <div className="text-sm text-gray-500">{c.email}</div>
                  <div className="text-sm text-gray-400">
                    {c.ordersCount} orders · ₹{c.totalSpent} spent
                    {c.defaultAddress && ` · ${c.defaultAddress.city}, ${c.defaultAddress.province}`}
                  </div>
                </div>
                <button className="px-4 py-2 bg-gray-100 rounded-lg hover:bg-gray-200 text-sm">
                  Compute Tags →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Computing */}
      {computing && (
        <div className="bg-white rounded-lg shadow p-8 text-center">
          <div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full mx-auto mb-4"></div>
          <p>Computing properties from order history...</p>
        </div>
      )}

      {/* Tag Preview */}
      {tagPreview && selectedCustomer && !computing && (
        <div className="space-y-6">
          {/* Customer Header */}
          <div className="bg-white rounded-lg shadow p-4">
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-xl font-bold">{selectedCustomer.firstName} {selectedCustomer.lastName}</h2>
                <p className="text-gray-500">{selectedCustomer.email}</p>
                <p className="text-sm text-gray-400 mt-1">
                  ID: {selectedCustomer.id.replace('gid://shopify/Customer/', '')}
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedCustomer(null)
                  setTagPreview(null)
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                ← Back to search
              </button>
            </div>

            {/* Existing Tags */}
            {tagPreview.existingTags.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-medium text-gray-500 mb-2">Existing Tags ({tagPreview.existingTags.length})</h3>
                <div className="flex flex-wrap gap-2">
                  {tagPreview.existingTags.map((tag) => (
                    <span key={tag} className="px-2 py-1 bg-gray-100 text-gray-600 rounded text-sm">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Computed Properties by Group */}
          {Object.entries(groupedProperties).map(([group, props]) => (
            <div key={group} className="bg-white rounded-lg shadow">
              <div className="p-4 border-b bg-blue-50">
                <h3 className="font-semibold text-blue-800">{group}</h3>
              </div>
              <div className="divide-y">
                {props.map((prop) => (
                  <div key={prop.name} className="p-4 flex justify-between items-center">
                    <div>
                      <div className="font-medium">{prop.name}</div>
                      <div className="text-sm text-gray-500">{prop.source}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-sm bg-green-100 text-green-800 px-3 py-1 rounded">
                        {prop.tag}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* New Tags Summary */}
          <div className="bg-white rounded-lg shadow p-4">
            <h3 className="font-semibold mb-3">New Tags to Apply ({tagPreview.newTags.length})</h3>
            <div className="flex flex-wrap gap-2 mb-4">
              {tagPreview.newTags.map((tag) => (
                <span key={tag} className="px-3 py-1 bg-green-100 text-green-800 rounded-full text-sm font-medium">
                  {tag}
                </span>
              ))}
            </div>

            {tagPreview.newTags.length > 0 ? (
              <button
                onClick={applyTags}
                disabled={applying}
                className="w-full py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 font-medium"
              >
                {applying ? 'Applying Tags...' : `Apply ${tagPreview.newTags.length} Tags to Customer`}
              </button>
            ) : (
              <div className="text-center text-gray-500 py-2">
                All computed tags already exist on customer
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
