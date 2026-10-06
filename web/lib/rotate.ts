/** `items` starting at `offset`, wrapping round to the start. */
export function rotate<T>(items: T[], offset: number): T[] {
  if (!items.length) return []
  const k = ((offset % items.length) + items.length) % items.length
  return [...items.slice(k), ...items.slice(0, k)]
}
