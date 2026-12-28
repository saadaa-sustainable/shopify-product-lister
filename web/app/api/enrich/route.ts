import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { enrichRule } from '@/lib/enrichment'

// In-process cache (survives warm function invocations on Vercel)
const cache = new Map<string, { category: string; gender: string; wearType: string }>()

export async function POST(req: NextRequest) {
  const caller = await requireUser()
  if (caller instanceof Response) return caller
  const { title } = await req.json()
  if (!title) return NextResponse.json({ category: '', gender: '', wearType: '' })

  if (cache.has(title)) return NextResponse.json(cache.get(title))

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (apiKey) {
    try {
      const { default: Anthropic } = await import('@anthropic-ai/sdk')
      const client = new Anthropic({ apiKey })
      const msg = await client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 120,
        system: `You are a product catalog assistant for a fashion brand.
Given a product title, reply with EXACTLY ONE line of compact JSON (no markdown) with:
  category — Shopify-style category e.g. "T-shirts", "Polo Shirts", "Hoodies & Sweatshirts", "Pants", "Shorts", "Tops", "Skirts", "Dresses", "Tunics"
  wear_type — "Topwear" or "Bottomwear"
  gender    — "Men", "Women", "Unisex", or ""`,
        messages: [{ role: 'user', content: `Product title: ${title}` }],
      })
      const text = (msg.content[0] as { type: string; text?: string }).text ?? ''
      const m = text.match(/\{[^{}]*\}/)
      if (m) {
        const data = JSON.parse(m[0])
        const result = {
          category:  String(data.category ?? '').trim(),
          gender:    String(data.gender ?? '').trim(),
          wearType:  String(data.wear_type ?? '').trim(),
        }
        cache.set(title, result)
        return NextResponse.json(result)
      }
    } catch { /* fall through to rule-based */ }
  }

  const result = enrichRule(title)
  cache.set(title, result)
  return NextResponse.json(result)
}
