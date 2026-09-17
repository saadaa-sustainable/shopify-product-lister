'use client'

import { useCallback } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

/** A piece of page state that lives in the URL query string.
 *
 *  For anything a page shows as a "view" — an open record, a tab — this is the difference between
 *  a screen that survives refresh, back, and a sidebar click, and one that snaps to its default.
 *  `replace` keeps the history clean for tabs; pass `push: true` for opening a record so Back
 *  returns to the list.
 */
export function useUrlParam(key: string, fallback = ''): [string, (value: string | null, opts?: { push?: boolean }) => void] {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const value = params.get(key) ?? fallback

  const set = useCallback((next: string | null, opts?: { push?: boolean }) => {
    const q = new URLSearchParams(params.toString())
    if (next === null || next === '' || next === fallback) q.delete(key)
    else q.set(key, next)
    const url = q.size ? `${pathname}?${q}` : pathname
    if (opts?.push) router.push(url, { scroll: false })
    else router.replace(url, { scroll: false })
  }, [key, fallback, params, pathname, router])

  return [value, set]
}
