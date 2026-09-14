import { getSessionUser } from '@/lib/auth'
import { TeamPanel } from '@/components/admin/TeamPanel'

/** Team & access. Everything interactive lives in TeamPanel; this only knows who is looking. */
export default async function AdminPage() {
  const user = await getSessionUser()
  return <TeamPanel currentEmail={user?.email ?? ''} />
}
