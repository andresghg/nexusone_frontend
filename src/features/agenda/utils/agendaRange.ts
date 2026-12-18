import { addDays, isValidDate } from '@/features/billing/utils/dates'
import { MAX_RANGE_DAYS } from '../constants'
import { dayBoundsUtc } from './zonedTime'

/** Lunes (0) a domingo (6): día de la semana de una fecha de calendario. */
function weekdayIndex(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7
}

/** Las siete fechas de la semana (lunes a domingo) que contiene `date`. */
export function weekDates(date: string): string[] {
  const monday = addDays(date, -weekdayIndex(date))
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** Días entre dos fechas de calendario (to − from). */
export function daysBetween(from: string, to: string): number {
  const ms = (value: string) => {
    const [y, m, d] = value.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((ms(to) - ms(from)) / 86_400_000)
}

export type RangeCheck = { ok: true; startsAt: Date; endsAt: Date } | { ok: false; error: string }

/** Rango de fechas (ambas incluidas) → instantes UTC [inicio, fin), validando orden y tamaño. */
export function rangeBoundsUtc(from: string, to: string, timeZone: string): RangeCheck {
  if (!isValidDate(from) || !isValidDate(to)) return { ok: false, error: 'Fecha inválida' }
  if (to < from) return { ok: false, error: 'La fecha final no puede ser anterior a la inicial' }
  if (daysBetween(from, to) + 1 > MAX_RANGE_DAYS) return { ok: false, error: `El rango no puede pasar de ${MAX_RANGE_DAYS} días` }
  return { ok: true, startsAt: dayBoundsUtc(from, timeZone).start, endsAt: dayBoundsUtc(to, timeZone).end }
}

/** Primer día (YYYY-MM-01) del mes de una fecha. */
export const firstOfMonth = (date: string) => `${date.slice(0, 8)}01`

/** Primer día del mes que está `months` meses antes (−) o después (+) del mes de `date`. */
export function addMonths(date: string, months: number): string {
  const [year, month] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10)
}

/**
 * Las fechas de la grilla de un mes: desde el lunes de la semana que contiene el día 1 hasta el domingo de la que
 * contiene el último día. Son 28, 35 o 42 fechas (nunca más de MAX_RANGE_DAYS) e incluyen días de los meses vecinos.
 */
export function monthGridDates(date: string): string[] {
  const first = firstOfMonth(date)
  const last = addDays(addMonths(first, 1), -1)
  const start = weekDates(first)[0]
  const end = weekDates(last)[6]
  return Array.from({ length: daysBetween(start, end) + 1 }, (_, i) => addDays(start, i))
}
