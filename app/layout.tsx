import type { Metadata, Viewport } from 'next'
import 'leaflet/dist/leaflet.css'
import '../src/index.css'
import { AppShell } from '../src/app-shell'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
}

export const metadata: Metadata = {
  title: 'Nawathena | Accommodation Across Sri Lanka',
  description:
    'Discover and list boarding, rooms, annexes, and homes across Sri Lanka.',
  icons: {
    icon: '/assets/logos/main_logo.png',
    shortcut: '/assets/logos/main_logo.png',
    apple: '/assets/logos/main_logo.png',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body>
        <AppShell />
        {children}
      </body>
    </html>
  )
}
