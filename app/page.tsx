import type { Metadata } from 'next'
import { SITE } from '@/config/site'
import { Landing } from '@/features/landing/components/Landing'

export const metadata: Metadata = {
  title: `${SITE.name} · ${SITE.tagline}`,
  description: SITE.description,
}

// Página estática (sin consultar la sesión): los botones se ajustan en el navegador según haya sesión o no.
export default function HomePage() {
  return <Landing />
}
