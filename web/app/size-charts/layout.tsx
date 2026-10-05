import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function SizeChartsLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || (user.role !== 'admin' && user.role !== 'uploader')) {
    redirect('/login')
  }

  return (
    // The list renders its own PageHero; the open chart keeps its EditorHeader.
    <AppShell title="Size Charts" user={user} current="size-charts" hideHeader>
      {children}
    </AppShell>
  )
}
