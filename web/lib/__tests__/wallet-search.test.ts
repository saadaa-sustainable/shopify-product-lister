import { searchCustomers } from '@/lib/wallet'
import type { ShopifyClient } from '@/lib/shopify-client'

/** Records each Shopify customer query; answers from `hits` (query → nodes). */
function fake(hits: Record<string, unknown[]> = {}) {
  const asked: string[] = []
  const client = { graphql: async (_q: string, v: { q?: string; id?: string }) => { asked.push(v.q ?? v.id ?? ''); return v.id ? { customer: null } : { customers: { nodes: hits[v.q!] ?? [] } } } }
  return { client: client as unknown as ShopifyClient, asked }
}

describe('wallet customer search', () => {
  it('turns a name into a prefix search on first name, last name and email (the "deveshbhargava" miss)', async () => {
    const { client, asked } = fake({ '(first_name:deveshbhargava* OR last_name:deveshbhargava* OR email:deveshbhargava*)': [{ id: 'gid://shopify/Customer/1' }] })
    expect(await searchCustomers(client, 'deveshbhargava')).toHaveLength(1)
    expect(asked).toHaveLength(1)
  })
  it('needs every word to match and falls back to Shopify search when the prefix search finds nobody', async () => {
    const { client, asked } = fake()
    await searchCustomers(client, 'Devesh  Bharg')
    expect(asked).toEqual(['(first_name:devesh* OR last_name:devesh* OR email:devesh*) AND (first_name:bharg* OR last_name:bharg* OR email:bharg*)', 'Devesh  Bharg'])
  })
  it('keeps phone, email and id searches exact', async () => {
    const { client, asked } = fake()
    await searchCustomers(client, '+91 98765 43210')
    await searchCustomers(client, 'a@b.com')
    await searchCustomers(client, '8514338226422')
    expect(asked).toEqual(['phone:*9876543210', 'email:"a@b.com"', 'gid://shopify/Customer/8514338226422'])
  })
  it('drops query syntax a user could type', async () => {
    const { client, asked } = fake()
    await searchCustomers(client, 'ani) OR tag:x')
    expect(asked[0]).toBe('(first_name:ani* OR last_name:ani* OR email:ani*) AND (first_name:or* OR last_name:or* OR email:or*) AND (first_name:tagx* OR last_name:tagx* OR email:tagx*)')
  })
})
