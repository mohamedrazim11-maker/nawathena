'use client'

import dynamic from 'next/dynamic'

const ClientApp = dynamic(
  () => import('./App').then((module) => module.App),
  { ssr: false },
)

export function AppShell() {
  return <ClientApp />
}
