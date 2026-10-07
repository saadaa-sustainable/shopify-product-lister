import { createHmac, timingSafeEqual } from 'node:crypto'

/** Shopify webhook signature: base64 HMAC-SHA256 of the raw body with the app's API secret key.
 *  No secret or no header → false (an unconfigured webhook refuses everything). */
export function validHmac(raw: string, header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false
  const want = createHmac('sha256', secret).update(raw, 'utf8').digest()
  const got = Buffer.from(header, 'base64')
  return got.length === want.length && timingSafeEqual(got, want)
}
