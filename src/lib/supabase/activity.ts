/** Cierra la sesión tras este tiempo sin actividad. */
export const INACTIVITY_MS = 30 * 60 * 1000
/** La marca de actividad solo se reescribe si tiene más de este tiempo: evita un Set-Cookie en cada request (y prefetch). */
export const ACTIVITY_REFRESH_MS = 60 * 1000

export type ActivityDecision = 'expired' | 'refresh' | 'keep'

/** `last` = valor de la cookie de actividad (NaN/0 si no existe). */
export function decideActivity(last: number, now: number): ActivityDecision {
  if (!last) return 'refresh'
  const idle = now - last
  if (idle > INACTIVITY_MS) return 'expired'
  return idle >= ACTIVITY_REFRESH_MS ? 'refresh' : 'keep'
}
