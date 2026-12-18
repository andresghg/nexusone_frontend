import type { Metadata } from 'next'
import { SITE } from '@/config/site'
import { Landing } from '@/features/landing/components/Landing'
import { getAuthUserId } from '@/lib/supabase/get-user-id'

export const metadata: Metadata = {
  title: `${SITE.name} · ${SITE.tagline}`,
  description: SITE.description,
}

export default async function HomePage() {
  const userId = await getAuthUserId()
  return <Landing signedIn={Boolean(userId)} />
}
