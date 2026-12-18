import { extendPaidUntil } from './paidUntil'

export type ModuleRow = { id: string; enabled: boolean; paidUntil: Date | null }

export type ActivationPlan =
  | { kind: 'insert'; paidUntil: Date } // el módulo nunca se había contratado
  | { kind: 'update'; rowId: string; paidUntil: Date } // renovar o reactivar una fila existente
  | { kind: 'keep' } // ya no vence: no se toca

/**
 * Qué hacer con un módulo al confirmarse su pago.
 * - Sin vencimiento (activo y `paid_until` nulo): se deja como está; pagar no lo puede volver temporal.
 * - Si no hay fila, se crea. Si hay, se renueva la más favorable (la activa que dura más) o, si todas están apagadas, la primera.
 * - Se suma a continuación de lo ya pagado, o desde el momento del pago si ya venció (ver extendPaidUntil).
 */
export function planActivation(rows: readonly ModuleRow[], months: number, paidAt: Date): ActivationPlan {
  if (rows.some((row) => row.enabled && row.paidUntil === null)) return { kind: 'keep' }
  if (rows.length === 0) return { kind: 'insert', paidUntil: extendPaidUntil(null, paidAt, months) }

  const active = rows.filter((row) => row.enabled)
  const target = active.length > 0 ? active.reduce((best, row) => (row.paidUntil! > best.paidUntil! ? row : best)) : rows[0]
  const current = target.enabled ? target.paidUntil : null // una fila apagada no aporta tiempo
  return { kind: 'update', rowId: target.id, paidUntil: extendPaidUntil(current, paidAt, months) }
}
