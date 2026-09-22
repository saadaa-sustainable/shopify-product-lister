import { NextRequest, NextResponse } from 'next/server'
import { clientFromEnv } from '@/lib/shopify-client'
import { getSessionUser } from '@/lib/auth'
import { logChange } from '@/lib/change-log'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  try {
    const { customerId, tags } = await req.json()

    if (!customerId) {
      return NextResponse.json({ error: 'Customer ID required' }, { status: 400 })
    }

    if (!tags || !Array.isArray(tags) || tags.length === 0) {
      return NextResponse.json({ error: 'Tags array required' }, { status: 400 })
    }

    const client = clientFromEnv()

    // First get existing tags
    const getQuery = `
      query GetCustomerTags($id: ID!) {
        customer(id: $id) {
          id
          tags
          displayName
          email
        }
      }
    `

    type GetResult = {
      customer: { id: string; tags: string[]; displayName?: string | null; email?: string | null } | null
    }

    const getResult = await client.graphql<GetResult>(getQuery, { id: customerId })

    if (!getResult.customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    }

    // Merge existing tags with new tags (dedupe)
    const existingTags = getResult.customer.tags || []
    const allTags = [...new Set([...existingTags, ...tags])]

    // Update customer tags
    const updateMutation = `
      mutation UpdateCustomerTags($input: CustomerInput!) {
        customerUpdate(input: $input) {
          customer {
            id
            tags
          }
          userErrors {
            field
            message
          }
        }
      }
    `

    type UpdateResult = {
      customerUpdate: {
        customer: { id: string; tags: string[] } | null
        userErrors: { field: string; message: string }[]
      }
    }

    const updateResult = await client.graphql<UpdateResult>(updateMutation, {
      input: {
        id: customerId,
        tags: allTags,
      },
    })

    if (updateResult.customerUpdate.userErrors.length > 0) {
      return NextResponse.json({
        error: updateResult.customerUpdate.userErrors.map(e => e.message).join(', '),
      }, { status: 400 })
    }

    const newTagsApplied = tags.filter(t => !existingTags.includes(t))

    // Main change-log audit trail (fire-and-forget, labeled 'Change').
    // getSessionUser reads request cookies, so resolve it before responding.
    const caller = await getSessionUser().catch(() => null)
    const who = getResult.customer?.displayName || getResult.customer?.email || customerId
    void logChange(
      caller?.name ?? 'Unknown',
      caller?.role ?? '',
      'Customer Tags Updated',
      `"${who}" — +${newTagsApplied.length} tag(s): ${newTagsApplied.join(', ') || '(already present)'}`,
      { history: { area: 'customer_tags', subject: who } },
    )

    return NextResponse.json({
      success: true,
      tagsApplied: newTagsApplied.length,
      totalTags: allTags.length,
      customer: updateResult.customerUpdate.customer,
    })
  } catch (e) {
    console.error('Apply customer tags error:', e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Apply failed' },
      { status: 500 }
    )
  }
}
