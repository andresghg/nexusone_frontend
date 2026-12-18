import type { AppointmentStatus } from '../types/agenda'

export type Slot = { id: string; startsAt: Date; endsAt: Date; resourceId: string | null; status: AppointmentStatus }
export type Candidate = { id?: string; startsAt: Date; endsAt: Date; resourceId: string | null }

/** ¿Se pisan dos tramos? Que uno termine justo cuando empieza el otro NO es cruce. */
export const overlaps = (a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }) => a.startsAt < b.endsAt && a.endsAt > b.startsAt

/**
 * Citas con las que se cruza una nueva (o una que se mueve). Solo cuentan las pendientes del MISMO profesional
 * (o todas las "sin profesional" entre sí): una cancelada libera el horario, y dos profesionales distintos no se estorban.
 */
export function findOverlaps(candidate: Candidate, existing: readonly Slot[]): Slot[] {
  return existing.filter((slot) => slot.id !== candidate.id && slot.status === 'scheduled' && slot.resourceId === candidate.resourceId && overlaps(candidate, slot))
}

/** Ids de las citas pendientes que se cruzan con otra pendiente del mismo profesional. */
export function conflictingIds(slots: readonly Slot[]): Set<string> {
  const ids = new Set<string>()
  const scheduled = slots.filter((s) => s.status === 'scheduled')
  for (let i = 0; i < scheduled.length; i++) {
    for (let j = i + 1; j < scheduled.length; j++) {
      if (scheduled[i].resourceId === scheduled[j].resourceId && overlaps(scheduled[i], scheduled[j])) {
        ids.add(scheduled[i].id)
        ids.add(scheduled[j].id)
      }
    }
  }
  return ids
}
