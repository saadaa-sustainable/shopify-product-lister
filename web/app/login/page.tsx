import { redirect } from 'next/navigation'
import { getCookieUser, getSessionUser, homeForRole } from '@/lib/auth'
import { googleConfigured } from '@/lib/google-oauth'
import { clientFromEnv } from '@/lib/shopify-client'
import { getAuthUsers } from '@/lib/user-store'
import { LoginFrame, type LoginStats } from '@/components/auth/LoginFrame'

export const revalidate = 0

type LoginQuery = {
  productsCount: { count: number }
  collectionsCount: { count: number }
  products: { nodes: { title: string; productType: string; featuredImage: { url: string } | null }[] }
}

/** Aggregate counts plus a few real product photos for the hero — no PII, and any failure
 *  falls back to dashes and no photos so the login page never breaks because Shopify or the
 *  sheet is slow. Photos: best-stocked active products, one per garment kind for variety. */
async function getLoginStats(): Promise<LoginStats> {
  const fallback = { products: '—', collections: '—', members: '—', photos: [] }
  try {
    const [data, users] = await Promise.all([
      clientFromEnv().graphql<LoginQuery>(
        '{ productsCount { count } collectionsCount { count } products(first: 100, sortKey: INVENTORY_TOTAL, reverse: true, query: "status:active") { nodes { title productType featuredImage { url } } } }'),
      getAuthUsers(),
    ])
    const nf = new Intl.NumberFormat('en-IN')
    const withImage = data.products.nodes.filter(p => p.featuredImage?.url)
    // One per garment kind ("…Linen Pant - Beige" → "pant") so the row is not five of the same thing.
    const kind = (p: { title: string; productType: string }) => p.title.split(' - ')[0].trim().split(/\s+/).pop()?.toLowerCase() || p.productType
    const seen = new Set<string>()
    const varied = withImage.filter(p => !seen.has(kind(p)) && !!seen.add(kind(p)))
    const photos = [...varied, ...withImage.filter(p => !varied.includes(p))].slice(0, 5).map(p => ({ src: p.featuredImage!.url, alt: p.title }))
    return { products: nf.format(data.productsCount.count), collections: nf.format(data.collectionsCount.count), members: nf.format(users.length), photos }
  } catch { return fallback }
}

/** Sign in with Google. The server picks the surface: the Google button whenever OAuth is
 *  configured, and the retired password form only when it is not, so a fresh deployment is
 *  never a locked door. An already-signed-in visitor is sent home. */
export default async function LoginPage() {
  const user = await getSessionUser()
  // A cookie issued for another role is shown the sign-in again: the proxy reads the cookie's role, the pages the
  // current one, and sending them "home" would bounce between the two.
  if (user && (await getCookieUser())?.role === user.role) redirect(homeForRole(user.role))
  return <LoginFrame googleEnabled={googleConfigured()} stats={await getLoginStats()} />
}
