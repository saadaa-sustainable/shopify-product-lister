/** Shopify builds each resized photo on its first request (~300 ms cold vs ~60 ms warm), so the first shopper on a
 *  new photo waits. Warming = requesting the copies the product page asks for, once, with the exact `?v=` URL
 *  (the CDN caches per full URL — dropping `?v=` warms a different entry and does nothing). */
export const WARM_WIDTHS = [700, 1350]

export function withWidth(url: string, w: number): string {
  const [base, q = ''] = url.split('?')
  const qs = q.split('&').filter(x => x && !x.startsWith('width='))
  qs.push(`width=${w}`)
  return `${base}?${qs.join('&')}`
}

/** `budgetMs`: no new batch starts after this long; what is left is counted as `skipped` (it warms on first view). */
export async function warmUrls(urls: string[], widths = WARM_WIDTHS, budgetMs = Infinity): Promise<{ ok: number; failed: number; skipped: number }> {
  const t0 = Date.now()
  const jobs = urls.filter(Boolean).flatMap(u => widths.map(w => withWidth(u, w)))
  let ok = 0, failed = 0
  for (let i = 0; i < jobs.length; i += 8) {
    if (Date.now() - t0 >= budgetMs) return { ok, failed, skipped: jobs.length - i }
    const rs = await Promise.allSettled(jobs.slice(i, i + 8).map(async u => {
      const r = await fetch(u, { signal: AbortSignal.timeout(20000) })
      await r.arrayBuffer()
      return r.ok
    }))
    for (const r of rs) (r.status === 'fulfilled' && r.value ? ok++ : failed++)
  }
  return { ok, failed, skipped: 0 }
}
