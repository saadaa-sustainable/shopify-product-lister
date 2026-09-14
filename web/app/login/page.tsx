import { redirect } from 'next/navigation'
import { getSessionUser, homeForRole } from '@/lib/auth'
import { googleConfigured } from '@/lib/google-oauth'
import { clientFromEnv } from '@/lib/shopify-client'
import { getAuthUsers } from '@/lib/user-store'
import { LoginFrame, type LoginStats } from '@/components/auth/LoginFrame'

export const revalidate = 0

/** Aggregate counts for the hero panel — no PII, and any failure falls back to dashes so the
 *  login page never breaks because Shopify or the sheet is slow. */
async function getLoginStats(): Promise<LoginStats> {
  const fallback = { products: '—', collections: '—', members: '—' }
  try {
    const [counts, users] = await Promise.all([
      clientFromEnv().graphql<{ productsCount: { count: number }; collectionsCount: { count: number } }>(
        '{ productsCount { count } collectionsCount { count } }'),
      getAuthUsers(),
    ])
    const nf = new Intl.NumberFormat('en-IN')
    return { products: nf.format(counts.productsCount.count), collections: nf.format(counts.collectionsCount.count), members: nf.format(users.length) }
  } catch { return fallback }
}

/** Sign in with Google. The server picks the surface: the Google button whenever OAuth is
 *  configured, and the retired password form only when it is not, so a fresh deployment is
 *  never a locked door. An already-signed-in visitor is sent home. */
export default async function LoginPage() {
  const user = await getSessionUser()
  if (user) redirect(homeForRole(user.role))
  return <LoginFrame googleEnabled={googleConfigured()} stats={await getLoginStats()} />
}
