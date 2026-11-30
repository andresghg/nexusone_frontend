import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.css'
import { Toaster } from "react-hot-toast";
import { THEME_INIT_SCRIPT } from '@/lib/theme-script'

export const metadata: Metadata = {
  title: 'NexusOne',
  description: 'NexusOne ERP Dashboard',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        {/* Aplica el tema guardado antes del primer pintado: sin destello de tema claro en modo oscuro */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        {children}
        <Toaster position="top-right"/>
      </body>
    </html>
  )
}
