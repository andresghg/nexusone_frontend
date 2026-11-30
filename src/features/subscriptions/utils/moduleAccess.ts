import { GRACE_DAYS } from '../constants'
import type { ModuleAccess } from '../types/subscription'

const DAY_MS = 24 * 60 * 60 * 1000
const daysUntil = (target: Date, now: Date) => Math.ceil((target.getTime() - now.getTime()) / DAY_MS)

/**
 * Estado de un módulo de una empresa en este instante. Se calcula con la fecha, sin procesos programados:
 * - sin `paidUntil` → sin vencimiento (empresas anteriores al cobro, o cortesías).
 * - antes de `paidUntil` → active. Desde `paidUntil` hasta `paidUntil + gracia` → grace (borde inferior incluido).
 * - desde el fin de la gracia → read_only.
 */
export function moduleAccess(
  module: { enabled: boolean; paidUntil: Date | null },
  now: Date,
  graceDays: number = GRACE_DAYS,
): ModuleAccess {
  if (!module.enabled) return { state: 'off', paidUntil: module.paidUntil, graceEndsAt: null, daysLeft: null }
  if (!module.paidUntil) return { state: 'active', paidUntil: null, graceEndsAt: null, daysLeft: null }

  const graceEndsAt = new Date(module.paidUntil.getTime() + graceDays * DAY_MS)
  if (now < module.paidUntil) {
    return { state: 'active', paidUntil: module.paidUntil, graceEndsAt, daysLeft: daysUntil(module.paidUntil, now) }
  }
  if (now < graceEndsAt) {
    return { state: 'grace', paidUntil: module.paidUntil, graceEndsAt, daysLeft: daysUntil(graceEndsAt, now) }
  }
  return { state: 'read_only', paidUntil: module.paidUntil, graceEndsAt, daysLeft: null }
}
