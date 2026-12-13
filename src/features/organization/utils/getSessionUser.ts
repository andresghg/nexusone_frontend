import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export type SessionUser = {
  id: string
  email: string | undefined
  user_metadata: Record<string, unknown>
}

/**
 * Usuario de la sesión, leído del JWT ya validado (`getClaims`): sin viaje a Supabase Auth en cada render.
 * `user_metadata` es la copia que viaja en el token; para datos que cambian (nombre, avatar) usa la tabla de perfiles.
 */
export const getSessionUser = cache(async (): Promise<SessionUser> => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const claims = data?.claims
  if (!claims?.sub) redirect('/auth/login')
  return { id: claims.sub, email: claims.email, user_metadata: claims.user_metadata ?? {} }
})
