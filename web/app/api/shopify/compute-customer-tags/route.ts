import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

interface ComputedProperty {
  name: string
  value: string
  tag: string
  group: string
  source: string
}

// Zone mapping for Indian states
const stateToZone: Record<string, string> = {
  'Delhi': 'North', 'Haryana': 'North', 'Punjab': 'North', 'Uttar Pradesh': 'North',
  'Uttarakhand': 'North', 'Himachal Pradesh': 'North', 'Jammu and Kashmir': 'North',
  'Rajasthan': 'North', 'Chandigarh': 'North',
  'Maharashtra': 'West', 'Gujarat': 'West', 'Goa': 'West', 'Madhya Pradesh': 'West',
  'Tamil Nadu': 'South', 'Karnataka': 'South', 'Kerala': 'South', 'Andhra Pradesh': 'South',
  'Telangana': 'South', 'Puducherry': 'South',
  'West Bengal': 'East', 'Odisha': 'East', 'Bihar': 'East', 'Jharkhand': 'East',
  'Assam': 'East', 'Sikkim': 'East', 'Meghalaya': 'East', 'Tripura': 'East',
  'Chhattisgarh': 'Central',
}

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  try {
    const { customerId } = await req.json()

    if (!customerId) {
      return NextResponse.json({ error: 'Customer ID required' }, { status: 400 })
    }

    const client = clientFromEnv()

    // Fetch customer with orders
    const customerQuery = `
      query GetCustomerWithOrders($id: ID!) {
        customer(id: $id) {
          id
          email
          firstName
          lastName
          tags
          numberOfOrders
          amountSpent { amount }
          defaultAddress {
            city
            province
            zip
          }
          orders(first: 100, sortKey: CREATED_AT, reverse: true) {
            edges {
              node {
                id
                name
                createdAt
                totalPriceSet { shopMoney { amount } }
                displayFinancialStatus
                lineItems(first: 50) {
                  edges {
                    node {
                      title
                      quantity
                      variant {
                        id
                        sku
                        selectedOptions { name value }
                      }
                      product {
                        id
                        tags
                        productType
                      }
                    }
                  }
                }
                discountCodes
              }
            }
          }
        }
      }
    `

    type OrderNode = {
      id: string
      name: string
      createdAt: string
      totalPriceSet: { shopMoney: { amount: string } }
      displayFinancialStatus: string
      lineItems: {
        edges: {
          node: {
            title: string
            quantity: number
            variant: { id: string; sku: string; selectedOptions: { name: string; value: string }[] } | null
            product: { id: string; tags: string[]; productType: string } | null
          }
        }[]
      }
      discountCodes: string[]
    }

    type CustomerResult = {
      customer: {
        id: string
        email: string
        firstName: string
        lastName: string
        tags: string[]
        numberOfOrders: number
        amountSpent: { amount: string }
        defaultAddress: { city: string; province: string; zip: string } | null
        orders: { edges: { node: OrderNode }[] }
      } | null
    }

    const result = await client.graphql<CustomerResult>(customerQuery, { id: customerId })

    if (!result.customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    }

    const customer = result.customer
    const orders = customer.orders.edges.map(e => e.node)
    const properties: ComputedProperty[] = []

    // IDENTITY
    const shopifyId = customer.id.replace('gid://shopify/Customer/', '')
    properties.push({
      name: 'customer_id',
      value: shopifyId,
      tag: `customer_id - ${shopifyId}`,
      group: 'IDENTITY',
      source: 'Shopify',
    })

    // DEMOGRAPHICS
    if (customer.defaultAddress) {
      const { city, province } = customer.defaultAddress
      if (city) {
        properties.push({
          name: 'city',
          value: city,
          tag: `city - ${city}`,
          group: 'DEMOGRAPHICS',
          source: 'Shopify Address',
        })
      }
      if (province) {
        properties.push({
          name: 'state',
          value: province,
          tag: `state - ${province}`,
          group: 'DEMOGRAPHICS',
          source: 'Shopify Address',
        })
        const zone = stateToZone[province] || 'Other'
        properties.push({
          name: 'zone',
          value: zone,
          tag: `zone - ${zone}`,
          group: 'DEMOGRAPHICS',
          source: 'Computed from state',
        })
      }
    }

    // ORDER METRICS
    const totalOrders = customer.numberOfOrders || orders.length
    properties.push({
      name: 'total_orders',
      value: String(totalOrders),
      tag: `total_orders - ${totalOrders}`,
      group: 'ORDER METRICS',
      source: 'Shopify Orders',
    })

    const totalSpend = Math.round(parseFloat(customer.amountSpent?.amount || '0'))
    properties.push({
      name: 'total_spend',
      value: String(totalSpend),
      tag: `total_spend - ${totalSpend}`,
      group: 'ORDER METRICS',
      source: 'Shopify Orders',
    })

    const avgOrderValue = totalOrders > 0 ? Math.round(totalSpend / totalOrders) : 0
    properties.push({
      name: 'average_order_value',
      value: String(avgOrderValue),
      tag: `average_order_value - ${avgOrderValue}`,
      group: 'ORDER METRICS',
      source: 'Shopify Orders',
    })

    // Date-based metrics
    if (orders.length > 0) {
      const firstOrder = orders[orders.length - 1]
      const lastOrder = orders[0]

      const formatDate = (d: string) => {
        const date = new Date(d)
        return `${date.getDate().toString().padStart(2, '0')}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getFullYear()}`
      }

      properties.push({
        name: 'first_order_date',
        value: formatDate(firstOrder.createdAt),
        tag: `first_order_date - ${formatDate(firstOrder.createdAt)}`,
        group: 'ORDER METRICS',
        source: 'Shopify Orders',
      })

      properties.push({
        name: 'last_order_date',
        value: formatDate(lastOrder.createdAt),
        tag: `last_order_date - ${formatDate(lastOrder.createdAt)}`,
        group: 'ORDER METRICS',
        source: 'Shopify Orders',
      })

      const daysSinceLast = Math.floor((Date.now() - new Date(lastOrder.createdAt).getTime()) / (1000 * 60 * 60 * 24))
      properties.push({
        name: 'days_since_last_order',
        value: String(daysSinceLast),
        tag: `days_since_last_order - ${daysSinceLast}`,
        group: 'ORDER METRICS',
        source: 'Computed',
      })
    }

    // SEGMENTS
    const customerType = totalOrders > 1 ? 'Repeat' : 'First-time'
    properties.push({
      name: 'customer_type',
      value: customerType,
      tag: `customer_type - ${customerType}`,
      group: 'SEGMENTS',
      source: 'Computed',
    })

    // Dormancy bucket
    if (orders.length > 0) {
      const daysSinceLast = Math.floor((Date.now() - new Date(orders[0].createdAt).getTime()) / (1000 * 60 * 60 * 24))
      let dormancyBucket = '0-30 days'
      if (daysSinceLast > 90) dormancyBucket = '90+ days'
      else if (daysSinceLast > 60) dormancyBucket = '60-90 days'
      else if (daysSinceLast > 30) dormancyBucket = '30-60 days'

      properties.push({
        name: 'dormancy_bucket',
        value: dormancyBucket,
        tag: `dormancy_bucket - ${dormancyBucket}`,
        group: 'SEGMENTS',
        source: 'Computed',
      })
    }

    // PURCHASE PREFERENCES - Count by product tags
    const categoryCounts: Record<string, number> = {
      'Men Topwear': 0,
      'Men Bottomwear': 0,
      'Women Topwear': 0,
      'Women Bottomwear': 0,
    }
    const sizeCounts: Record<string, Record<string, number>> = { men: {}, women: {} }
    let lastSku = ''
    const productTypes: Record<string, number> = {}

    for (const order of orders) {
      for (const lineItem of order.lineItems.edges) {
        const item = lineItem.node
        const qty = item.quantity || 1

        // Count categories from product tags
        if (item.product?.tags) {
          for (const tag of item.product.tags) {
            if (categoryCounts[tag] !== undefined) {
              categoryCounts[tag] += qty
            }
          }

          // Detect gender from tags
          const isMen = item.product.tags.some(t => t.toLowerCase().includes('men') && !t.toLowerCase().includes('women'))
          const isWomen = item.product.tags.some(t => t.toLowerCase().includes('women'))

          // Count sizes
          if (item.variant?.selectedOptions) {
            const sizeOpt = item.variant.selectedOptions.find(o => o.name.toLowerCase() === 'size')
            if (sizeOpt) {
              const sizeKey = isWomen ? 'women' : 'men'
              sizeCounts[sizeKey][sizeOpt.value] = (sizeCounts[sizeKey][sizeOpt.value] || 0) + qty
            }
          }
        }

        // Product type
        if (item.product?.productType) {
          productTypes[item.product.productType] = (productTypes[item.product.productType] || 0) + qty
        }

        // Track last SKU
        if (item.variant?.sku) {
          lastSku = item.variant.sku
        }
      }
    }

    // Add category counts
    for (const [cat, count] of Object.entries(categoryCounts)) {
      if (count > 0) {
        const propName = cat.toLowerCase().replace(/ /g, '_') + '_purchased_Count'
        properties.push({
          name: propName,
          value: String(count),
          tag: `${propName} - ${count}`,
          group: 'PURCHASE PREFERENCES',
          source: 'Shopify Orders',
        })
      }
    }

    // Primary/Secondary category
    const sortedCats = Object.entries(categoryCounts)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])

    if (sortedCats.length > 0) {
      properties.push({
        name: 'primary_purchase_category',
        value: sortedCats[0][0],
        tag: `primary_purchase_category - ${sortedCats[0][0]}`,
        group: 'PURCHASE PREFERENCES',
        source: 'Shopify Orders',
      })
    }
    if (sortedCats.length > 1) {
      properties.push({
        name: 'secondary_purchase_category',
        value: sortedCats[1][0],
        tag: `secondary_purchase_category - ${sortedCats[1][0]}`,
        group: 'PURCHASE PREFERENCES',
        source: 'Shopify Orders',
      })
    }

    // Most purchased product type
    const sortedTypes = Object.entries(productTypes).sort((a, b) => b[1] - a[1])
    if (sortedTypes.length > 0) {
      properties.push({
        name: 'most_purchased_product_type',
        value: sortedTypes[0][0],
        tag: `most_purchased_product_type - ${sortedTypes[0][0]}`,
        group: 'PURCHASE PREFERENCES',
        source: 'Shopify Orders',
      })
    }

    // Last purchased SKU
    if (lastSku) {
      properties.push({
        name: 'last_purchased_sku',
        value: lastSku,
        tag: `last_purchased_sku - ${lastSku}`,
        group: 'PURCHASE PREFERENCES',
        source: 'Shopify Orders',
      })
    }

    // SIZE & FIT
    const getMostFrequentSize = (sizes: Record<string, number>) => {
      const sorted = Object.entries(sizes).sort((a, b) => b[1] - a[1])
      return sorted.length > 0 ? sorted[0][0] : null
    }

    const menSize = getMostFrequentSize(sizeCounts.men)
    if (menSize) {
      properties.push({
        name: 'men_size',
        value: menSize,
        tag: `men_size - ${menSize}`,
        group: 'SIZE & FIT',
        source: 'Order line items',
      })
    }

    const womenSize = getMostFrequentSize(sizeCounts.women)
    if (womenSize) {
      properties.push({
        name: 'women_size',
        value: womenSize,
        tag: `women_size - ${womenSize}`,
        group: 'SIZE & FIT',
        source: 'Order line items',
      })
    }

    // PAYMENT BEHAVIOR
    let discountOrderCount = 0
    for (const order of orders) {
      if (order.discountCodes && order.discountCodes.length > 0) {
        discountOrderCount++
      }
    }

    if (orders.length > 0) {
      const discountUser = discountOrderCount > 0 ? 'TRUE' : 'FALSE'
      properties.push({
        name: 'discount_user',
        value: discountUser,
        tag: `discount_user - ${discountUser}`,
        group: 'PAYMENT BEHAVIOR',
        source: 'Shopify Orders',
      })
    }

    // Generate new tags (exclude already existing)
    const existingTags = customer.tags || []
    const newTags = properties
      .map(p => p.tag)
      .filter(tag => !existingTags.includes(tag))

    return NextResponse.json({
      customer: {
        id: customer.id,
        email: customer.email,
        firstName: customer.firstName,
        lastName: customer.lastName,
        ordersCount: totalOrders,
        totalSpent: String(totalSpend),
        tags: existingTags,
        defaultAddress: customer.defaultAddress,
      },
      properties,
      newTags,
      existingTags,
    })
  } catch (e) {
    console.error('Compute customer tags error:', e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Compute failed' },
      { status: 500 }
    )
  }
}
