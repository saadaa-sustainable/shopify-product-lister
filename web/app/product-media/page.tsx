import { getSessionUser } from '@/lib/auth'
import { readWebsiteMedia } from '@/lib/website-media'
import ProductMediaClient from '@/components/product-media/ProductMediaClient'

export const dynamic = 'force-dynamic'

// Product media (canvas board ProductMedia): every website photo by colour and shot type, with
// name / CDN / Drive copy, from the DAM's website_media table.
export default async function ProductMediaPage() {
  const user = await getSessionUser()
  const data = await readWebsiteMedia()
  return <ProductMediaClient data={data} isAdmin={user?.role === 'admin'} />
}
