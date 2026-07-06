import type { Metadata, Viewport } from 'next'
import { Space_Grotesk, Manrope, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import { getActiveBrandId } from '@/lib/brands/server'
import FXLayer from '@/components/ui/FXLayer'
import { ToastProvider } from '@/components/ui/Toast'

const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-display', display: 'swap' })
const body = Manrope({ subsets: ['latin'], variable: '--font-body', display: 'swap' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' })

export const metadata: Metadata = {
  title: 'Product Lister — Ops Console',
  description: 'Bulk-upload products from Excel to Shopify',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const brandId = await getActiveBrandId()
  return (
    <html
      lang="en"
      className={`h-full antialiased ${display.variable} ${body.variable} ${mono.variable}`}
      data-brand={brandId}
    >
      <head>
        {/* Prevents dark-mode flash: runs before first paint, reads saved preference */}
        <script dangerouslySetInnerHTML={{ __html: `
          (function(){
            try {
              var root = document.documentElement;
              var dark = localStorage.getItem('theme') === 'dark';
              root.classList.toggle('dark', dark);
              root.style.colorScheme = dark ? 'dark' : 'light';
            } catch(e) {}
          })();
        `}} />
      </head>
      <body className="min-h-full flex flex-col">
        <FXLayer />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  )
}
