import { GRACE_DAYS } from '../constants'
import type { ModuleAccess, ModuleAccessState, ModuleRecord } from '../types/subscription'
import { moduleAccess } from './moduleAccess'

const RANK: Record<ModuleAccessState, number> = { active: 3, grace: 2, read_only: 1, off: 0 }

// A igual estado gana el que dura más: sin vencimiento > fecha más lejana
const farther = (a: ModuleAccess, b: ModuleAccess) => {
  if (a.paidUntil === null && b.paidUntil !== null) return a
  if (b.paidUntil === null && a.paidUntil !== null) return b
  return (a.paidUntil?.getTime() ?? 0) >= (b.paidUntil?.getTime() ?? 0) ? a : b
}

/**
 * Estado de cada módulo de la empresa a partir de lo guardado. Si por algún motivo un módulo tiene más de una fila
 * (la tabla no lo impide), vale la más favorable: una fila vencida no apaga un módulo que otra mantiene pagado.
 */
export function buildModuleAccessMap(
  records: readonly ModuleRecord[],
  now: Date,
  graceDays: number = GRACE_DAYS,
): Record<string, ModuleAccess> {
  const best = new Map<string, ModuleAccess>()
  for (const record of records) {
    const next = moduleAccess(record, now, graceDays)
    const current = best.get(record.moduleKey)
    if (!current) best.set(record.moduleKey, next)
    else if (RANK[next.state] > RANK[current.state]) best.set(record.moduleKey, next)
    else if (RANK[next.state] === RANK[current.state]) best.set(record.moduleKey, farther(current, next))
  }
  return Object.fromEntries(best)
}
