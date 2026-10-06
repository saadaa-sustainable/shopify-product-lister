import type { Metadata, Viewport } from 'next'
import { Geist, Space_Grotesk, Geist_Mono, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import './kit.css'
import { ToastProvider } from '@/components/ui/Toast'
import { MotionProvider } from '@/lib/motion'
import { RAIL_BOOT_SCRIPT } from '@/lib/rail'

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-geist-sans',
  display: 'swap',
})

// Display face for headings / brand moments (see h1–h4 + .font-display in globals.css)
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display-face',
  display: 'swap',
})

// Mono face for SKUs, counts, tabular data (.font-mono in globals.css)
const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
  display: 'swap',
})

// Kit mono face for ids / SKUs (.k-id). UI text in the kit is system Helvetica Neue.
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jb-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Saadaa Lister',
  description: 'Create, validate, and manage Shopify catalog operations.',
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
      suppressHydrationWarning
      lang="en"
      className={`h-full antialiased ${geistSans.variable} ${spaceGrotesk.variable} ${geistMono.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        {/* Prevents dark-mode flash: runs before first paint, reads saved preference */}
        <script dangerouslySetInnerHTML={{ __html: `
          (function(){
            try {
              var saved = localStorage.getItem('theme');
              if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
                document.documentElement.classList.add('dark');
              }
            } catch(e) {}
          })();
        `}} />
        {/* Side-nav rail: pinned-open choice applied before first paint (lib/rail.ts). */}
        <script dangerouslySetInnerHTML={{ __html: RAIL_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <a
          href="#main-content"
          className="fixed left-4 top-3 z-[70] -translate-y-20 rounded-md bg-[var(--brand-primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-foreground)] transition-transform focus:translate-y-0"
        >
          Skip to content
        </a>
        <MotionProvider>
          <div className="relative flex min-h-full flex-1 flex-col">
            <ToastProvider>{children}</ToastProvider>
          </div>
        </MotionProvider>
      </body>
    </html>
  )
}
