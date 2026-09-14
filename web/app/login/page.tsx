import { redirect } from 'next/navigation'
import { getSessionUser, homeForRole } from '@/lib/auth'
import { googleConfigured } from '@/lib/google-oauth'
import { LoginFrame } from '@/components/auth/LoginFrame'

/** Sign in with Google. The server picks the surface: the Google button whenever OAuth is
 *  configured, and the retired password form only when it is not, so a fresh deployment is
 *  never a locked door. An already-signed-in visitor is sent home. */
export default async function LoginPage() {
  const user = await getSessionUser()
  if (user) redirect(homeForRole(user.role))
  return <LoginFrame googleEnabled={googleConfigured()} />
}
