import 'server-only'
import { cache } from 'react'
import { createClient } from './server'

/**
 * Id del usuario autenticado en el servidor (o undefined si no hay sesión).
 * Valida la firma del JWT localmente (`getClaims`): no hace viaje a Supabase Auth cuando el proyecto
 * usa claves de firma asimétricas. Úsalo para lecturas y acciones comunes.
 */
export const getAuthUserId = cache(async () => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  return data?.claims?.sub
})

/**
 * Igual que `getAuthUserId`, pero consulta al servidor de Auth (detecta sesiones revocadas o usuarios
 * eliminados antes de que venza el token). Úsalo en acciones sensibles: pagos, roles, invitaciones, anulaciones.
 */
export async function getVerifiedUserId() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user?.id
}
