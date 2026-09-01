import { getSessionUser } from '@/lib/auth'
import ProductMasterClient from '@/components/product-master/ProductMasterClient'

export default async function ProductMasterPage() {
  const user = await getSessionUser()
  // The API enforces this too; the flag only hides controls the server would reject.
  return <ProductMasterClient canManage={user?.role === 'admin'} />
}
