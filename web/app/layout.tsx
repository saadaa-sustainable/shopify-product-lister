import type { Metadata } from 'next'
import './globals.css'
import { getActiveBrandId } from '@/lib/brands/server'

export const metadata: Metadata = {
  title: 'Shopify Product Lister',
  description: 'Bulk-upload products from Excel to Shopify',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const brandId = await getActiveBrandId()
  return (
    <html lang="en" className="h-full antialiased" data-brand={brandId}>
      <head>
        {/* Prevents dark-mode flash: runs before first paint, reads saved preference */}
        <script dangerouslySetInnerHTML={{ __html: `
          (function(){
            try {
              if (localStorage.getItem('theme') === 'dark') {
                document.documentElement.classList.add('dark');
              }
            } catch(e) {}
          })();
        `}} />
      </head>
      <body className="min-h-full flex flex-col" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
        {children}
      </body>
    </html>
  )
}
