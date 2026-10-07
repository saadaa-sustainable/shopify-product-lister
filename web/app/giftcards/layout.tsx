import AppShell from '@/components/AppShell'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function GiftCardsLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || user.role !== 'admin') redirect('/login')

  return (
    <AppShell title="Gift cards" user={user} current="giftcards" hideHeader>
      {children}
    </AppShell>
  )
}
