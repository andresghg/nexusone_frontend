/** Suma meses de calendario en UTC. Si el día no existe en el mes destino, queda en el último (31 ene + 1 mes = 28/29 feb). */
export function addMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + months
  const lastDayOfTarget = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const result = new Date(date.getTime())
  result.setUTCDate(1) // evita el desborde al cambiar de mes
  result.setUTCFullYear(year, month, Math.min(date.getUTCDate(), lastDayOfTarget))
  return result
}

/**
 * Nueva fecha de vencimiento al pagar `months` meses.
 * - Si aún hay tiempo pagado, se suma a continuación (no se pierde lo ya pagado).
 * - Si ya venció, o no tenía vencimiento, se cuenta desde el momento del pago (no hay retroactivo).
 */
export function extendPaidUntil(current: Date | null, paidAt: Date, months: number): Date {
  const base = current && current > paidAt ? current : paidAt
  return addMonths(base, months)
}
