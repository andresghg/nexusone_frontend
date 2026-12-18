import type { AppointmentStatus } from '../types/agenda'

export type StatusChange = { ok: true } | { ok: false; error: string }

/**
 * Qué cambios de estado tienen sentido:
 * - Una cita pendiente puede atenderse, cancelarse o marcarse "no asistió".
 * - Atendida o "no asistió" solo cuando la cita ya empezó (no se atiende el futuro).
 * - Una cita cerrada (atendida, cancelada, no asistió) se reabre a pendiente para corregirla; entre cerradas no se salta.
 */
export function checkStatusChange(from: AppointmentStatus, to: AppointmentStatus, startsAt: Date, now: Date): StatusChange {
  if (from === to) return { ok: false, error: 'La cita ya tiene ese estado' }
  if (to === 'scheduled') return { ok: true } // reabrir
  if (from !== 'scheduled') return { ok: false, error: 'Reabre la cita antes de cambiarle el estado' }
  if ((to === 'completed' || to === 'no_show') && startsAt > now) return { ok: false, error: 'La cita aún no empieza' }
  return { ok: true }
}
