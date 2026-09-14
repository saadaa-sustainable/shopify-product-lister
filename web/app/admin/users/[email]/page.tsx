import { notFound } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getAuthUsers } from '@/lib/user-store'
import { memberView } from '@/lib/member-view'
import { MemberProfile } from '@/components/admin/MemberProfile'

/** /admin/users/<email> — one member in full. The admin layout above already guards the role. */
export default async function MemberPage({ params }: { params: Promise<{ email: string }> }) {
  const { email } = await params
  const wanted = decodeURIComponent(email).trim().toLowerCase()
  const [user, members] = await Promise.all([getSessionUser(), getAuthUsers()])
  const member = members.find(u => u.email === wanted)
  if (!member) notFound()
  return <MemberProfile initial={memberView(member)} currentEmail={user?.email ?? ''} mailOk={!!process.env.GOOGLE_APPS_SCRIPT_EMAIL_URL} />
}
