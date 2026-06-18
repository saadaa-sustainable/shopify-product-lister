import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { ToastProvider } from '@/components/ui/Toast'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Shopify Product Lister',
  description: 'Bulk-upload products from Excel to Shopify',
}

// Next 16 injects NO default viewport — without this, phones render at ~980px
// and every responsive breakpoint + mobile-density layer is defeated.
// viewportFit:'cover' enables env(safe-area-inset-*) for notched devices.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`h-full antialiased ${inter.variable}`}>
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
        <ToastProvider>
          {children}
        </ToastProvider>
      </body>
    </html>
  )
}
