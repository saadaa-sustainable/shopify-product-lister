import type { Metadata, Viewport } from 'next'
import { Inter, Space_Grotesk, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import { ToastProvider } from '@/components/ui/Toast'
import AuroraBackground from '@/components/ui/AuroraBackground'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

// Display face for headings / brand moments (see h1–h4 + .font-display in globals.css)
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
})

// Mono face for SKUs, counts, tabular data (.font-mono in globals.css)
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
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
    <html
      lang="en"
      className={`h-full antialiased ${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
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
      {/* Background/color come from globals.css (html + body rules), so both
          themes paint flash-free without an inline style. */}
      <body className="min-h-full flex flex-col">
        {/* Fixed aurora field (z-0) — everything else lives above it */}
        <AuroraBackground />
        <div className="relative z-[1] flex min-h-full flex-1 flex-col">
          <ToastProvider>
            {children}
          </ToastProvider>
        </div>
      </body>
    </html>
  )
}
