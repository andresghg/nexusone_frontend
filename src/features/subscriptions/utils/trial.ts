import { PAID_MODULE_KEYS } from '../types/subscription'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Módulos con que nace una empresa nueva. Sin prueba gratis (TRIAL_DAYS = 0) nace sin ninguno: hay que contratarlos.
 * Con prueba, todos quedan activos hasta hoy + los días de prueba y después pasan por gracia y solo lectura como
 * cualquier pago vencido.
 */
export function initialModuleRows(now: Date, trialDays: number): { moduleKey: string; paidUntil: Date }[] {
  if (!Number.isFinite(trialDays) || trialDays <= 0) return []
  const paidUntil = new Date(now.getTime() + Math.floor(trialDays) * DAY_MS)
  return PAID_MODULE_KEYS.map((moduleKey) => ({ moduleKey, paidUntil }))
}
