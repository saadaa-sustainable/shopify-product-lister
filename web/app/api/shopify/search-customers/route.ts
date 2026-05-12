import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'

export const runtime = 'nodejs'

interface Customer {
  id: string
  email: string
  firstName: string
  lastName: string
  ordersCount: string
  totalSpentV2: { amount: string }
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
              ordersCount
              totalSpentV2 {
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
      ordersCount: parseInt(edge.node.ordersCount) || 0,
      totalSpent: edge.node.totalSpentV2?.amount || '0',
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
