import AppHeader from '@/components/AppHeader'
import { AnimatedMain } from '@/components/AnimatedLayout'
import { getSessionUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function ColorsLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user || !['admin', 'uploader', 'graphic'].includes(user.role)) {
    redirect('/login')
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-base)' }}>
      <AppHeader
        title="Colors"
        subtitle="Swatch library · tap to copy"
        user={user}
        current="colors"
      />
      <AnimatedMain>{children}</AnimatedMain>
    </div>
  )
}
