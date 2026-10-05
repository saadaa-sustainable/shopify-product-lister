import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function ColorsLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader', 'graphic'].includes(user.role)) {
    redirect('/login')
  }

  return (
    <AppShell
      title="Colors"
      subtitle="Swatch library and image-color comparison"
      user={user}
      current="colors"
      hideHeader
    >
      {children}
    </AppShell>
  )
}
