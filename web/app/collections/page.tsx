import CollectionManager from '@/components/collections/CollectionManager'
import { getSessionUser } from '@/lib/auth'

export default async function CollectionsPage() {
  const user = await getSessionUser()
  return <CollectionManager role={user?.role ?? ''} />
}
