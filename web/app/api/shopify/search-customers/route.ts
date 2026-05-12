import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

type CustomerFilterField = 'customer_id' | 'email' | 'name' | 'tag' | 'city' | 'state'
type CustomerFilterOperator = 'contains' | 'equals' | 'not_contains'

interface FilterRule {
  field: CustomerFilterField
  operator: CustomerFilterOperator
  value: string
}

interface Customer {
  id: string
  email: string
  firstName: string
  lastName: string
  numberOfOrders: number
  amountSpent: { amount: string }
  tags: string[]
  defaultAddress: {
    city: string
    province: string
    zip: string
  } | null
}

interface SearchResult {
  customers: {
    edges: { node: Customer }[]
  }
}

function buildCustomerQuery(filters: FilterRule[]): string {
  const parts: string[] = []

  for (const f of filters) {
    const keywords = f.value.trim().split(/\s+/).filter(Boolean)
    if (!keywords.length) continue

    const fieldMap: Record<CustomerFilterField, string> = {
      customer_id: 'id',
      email: 'email',
      name: 'name',
      tag: 'tag',
      city: 'city',
      state: 'state',
    }
    const field = fieldMap[f.field]

    switch (f.operator) {
      case 'contains':
        parts.push(keywords.map(k => `${field}:*${k}*`).join(' AND '))
        break
      case 'equals':
        parts.push(keywords.map(k => `${field}:"${k}"`).join(' AND '))
        break
      case 'not_contains':
        parts.push(keywords.map(k => `-${field}:*${k}*`).join(' AND '))
        break
    }
  }

  return parts.join(' AND ')
}

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get('q')

  if (!query || query.trim().length < 2) {
    return NextResponse.json({ error: 'Query must be at least 2 characters' }, { status: 400 })
  }

  try {
    const client = clientFromEnv()

    const searchQuery = `
      query SearchCustomers($query: String!) {
        customers(first: 20, query: $query) {
          edges {
            node {
              id
              email
              firstName
              lastName
              numberOfOrders
              amountSpent {
                amount
              }
              tags
              defaultAddress {
                city
                province
                zip
              }
            }
          }
        }
      }
    `

    const result = await client.graphql<SearchResult>(searchQuery, { query })

    const customers = result.customers.edges.map((edge) => ({
      id: edge.node.id,
      email: edge.node.email || '',
      firstName: edge.node.firstName || '',
      lastName: edge.node.lastName || '',
      ordersCount: edge.node.numberOfOrders || 0,
      totalSpent: edge.node.amountSpent?.amount || '0',
      tags: edge.node.tags || [],
      defaultAddress: edge.node.defaultAddress,
    }))

    return NextResponse.json({ customers })
  } catch (e) {
    console.error('Search customers error:', e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Search failed' },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { filters } = body as { filters: FilterRule[] }

    if (!filters?.length) {
      return NextResponse.json({ error: 'No filters provided' }, { status: 400 })
    }

    const queryStr = buildCustomerQuery(filters)
    if (!queryStr) {
      return NextResponse.json({ error: 'No valid filter values' }, { status: 400 })
    }

    const client = clientFromEnv()

    const searchQuery = `
      query SearchCustomers($query: String!) {
        customers(first: 50, query: $query) {
          edges {
            node {
              id
              email
              firstName
              lastName
              numberOfOrders
              amountSpent {
                amount
              }
              tags
              defaultAddress {
                city
                province
                zip
              }
            }
          }
        }
      }
    `

    const result = await client.graphql<SearchResult>(searchQuery, { query: queryStr })

    const customers = result.customers.edges.map((edge) => ({
      id: edge.node.id,
      email: edge.node.email || '',
      firstName: edge.node.firstName || '',
      lastName: edge.node.lastName || '',
      ordersCount: edge.node.numberOfOrders || 0,
      totalSpent: edge.node.amountSpent?.amount || '0',
      tags: edge.node.tags || [],
      defaultAddress: edge.node.defaultAddress,
    }))

    return NextResponse.json({ customers, query: queryStr })
  } catch (e) {
    console.error('Search customers POST error:', e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Search failed' },
      { status: 500 }
    )
  }
}
