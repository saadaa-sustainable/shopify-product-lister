'use client'

import { useEffect, useState } from 'react'
import type { Bundle } from '@/lib/bundles'

/** Max photos a card shows — one per slot, Pick Any 6 at most. */
const MAX = 6
/** Handles per /resolve call; keeps the Shopify search string well under its limit. */
const CHUNK = 50

/** Member handles to photograph for a legacy bundle: the first N distinct colours it offers. */
export function mediaHandles(bundle: Bundle): string[] {
  return bundle.handles.slice(0, Math.min(MAX, Math.max(1, bundle.slotCount)))
}

/**
 * The photos a bundle card shows: one real member product per slot, so a Pick Any 2
 * reads as two products of the same family. Fewer distinct colours than slots repeat
 * (a one-colour co-ord really is "two of the same"); no member photos falls back to
 * the bundle product's own image.
 */
export function bundlePhotos(bundle: Bundle, memberImages: (string | null | undefined)[]): string[] {
  const n = Math.min(MAX, Math.max(1, bundle.slotCount))
  const found = memberImages.filter((u): u is string => !!u)
  if (!found.length) return bundle.parents[0]?.image ? [bundle.parents[0].image] : []
  return Array.from({ length: n }, (_, i) => found[i % found.length])
}

type Media = Record<string, string[]>

/**
 * Member photos for every bundle, fetched once after the list loads through the two
 * endpoints the editor already uses: /resolve for legacy handles (batched), /source
 * for family style codes. Cards render immediately with the bundle image and swap to
 * member photos as they arrive; a failed fetch just leaves the fallback.
 */
export function useBundleMedia(bundles: Bundle[] | null): Media {
  const [byHandle, setByHandle] = useState<Record<string, string | null>>({})
  const [byTag, setByTag] = useState<Record<string, string[]>>({})

  useEffect(() => {
    if (!bundles) return
    let alive = true
    const handles = [...new Set(bundles.filter(b => b.source === 'combo_config').flatMap(mediaHandles))].filter(h => !(h in byHandle))
    const tags = [...new Set(bundles.filter(b => b.source === 'combo_family' && b.styleCode).map(b => b.styleCode!))].filter(t => !(t in byTag))

    for (let i = 0; i < handles.length; i += CHUNK) {
      const chunk = handles.slice(i, i + CHUNK)
      fetch(`/api/shopify/bundles/resolve?handles=${encodeURIComponent(chunk.join(','))}`)
        .then(r => r.json())
        .then((d: { products?: { handle: string; image: string | null }[] }) => {
          if (!alive || !d.products) return
          setByHandle(prev => ({ ...prev, ...Object.fromEntries(d.products!.map(p => [p.handle, p.image])) }))
        })
        .catch(() => { /* card keeps its fallback image */ })
    }
    for (const tag of tags) {
      fetch(`/api/shopify/bundles/source?tag=${encodeURIComponent(tag)}`)
        .then(r => r.json())
        .then((d: { products?: { image: string | null; totalInventory: number | null }[] }) => {
          if (!alive || !d.products) return
          // In-stock colours first: those are the ones a shopper can actually pick.
          const imgs = [...d.products].sort((a, b) => Number((b.totalInventory ?? 0) > 0) - Number((a.totalInventory ?? 0) > 0)).map(p => p.image).filter((u): u is string => !!u).slice(0, MAX)
          setByTag(prev => ({ ...prev, [tag]: imgs }))
        })
        .catch(() => { /* card keeps its fallback image */ })
    }
    return () => { alive = false }
    // byHandle/byTag are read only to skip work already done; refetching on their change would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundles])

  const media: Media = {}
  for (const b of bundles ?? []) {
    const members = b.source === 'combo_family' ? byTag[b.styleCode ?? ''] ?? [] : mediaHandles(b).map(h => byHandle[h])
    media[b.id] = bundlePhotos(b, members)
  }
  return media
}
