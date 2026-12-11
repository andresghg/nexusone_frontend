import type { AgendaDayHours } from '../types/agenda'

/** Paso del horario: se abre y se cierra en cuartos de hora. */
export const HOURS_STEP_MINUTES = 15
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const // 1 = lunes … 7 = domingo (ISO)
export const WEEKDAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const

const DEFAULT_OPEN = '08:00'
const DEFAULT_CLOSE = '20:00'

/** Lo que usa una empresa que nunca configuró su horario: todos los días de 08:00 a 20:00. */
export const DEFAULT_HOURS: AgendaDayHours[] = WEEKDAYS.map((weekday) => ({ weekday, closed: false, open: DEFAULT_OPEN, close: DEFAULT_CLOSE }))

const pad = (n: number) => String(n).padStart(2, '0')

/** "09:30" → 570. 24:00 vale (1440) solo como hora de cierre. */
export function timeToMinutes(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time)
  if (!match) return null
  const [hours, minutes] = [Number(match[1]), Number(match[2])]
  if (minutes > 59) return null
  if (hours === 24) return minutes === 0 ? 1440 : null
  return hours <= 23 ? hours * 60 + minutes : null
}

/** 570 → "09:30"; 1440 → "24:00". */
export const minutesToTime = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

/** Día de la semana (1 = lunes … 7 = domingo) de una fecha "AAAA-MM-DD", sin depender de la zona horaria del servidor. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = domingo
  return dow === 0 ? 7 : dow
}

export type StoredDayHours = { weekday: number; openMinute: number | null; closeMinute: number | null }

/** Filas guardadas → siempre los 7 días en orden. Un día sin fila usa el valor por defecto. */
export function fromStored(rows: StoredDayHours[]): AgendaDayHours[] {
  if (rows.length === 0) return DEFAULT_HOURS.map((day) => ({ ...day }))
  const byDay = new Map(rows.map((row) => [row.weekday, row]))
  return DEFAULT_HOURS.map((fallback) => {
    const row = byDay.get(fallback.weekday)
    if (!row) return { ...fallback }
    if (row.openMinute === null || row.closeMinute === null) return { weekday: fallback.weekday, closed: true, open: fallback.open, close: fallback.close }
    return { weekday: fallback.weekday, closed: false, open: minutesToTime(row.openMinute), close: minutesToTime(row.closeMinute) }
  })
}

/** Los 7 días del formulario → filas para guardar. Un día cerrado queda con ambos minutos en NULL. */
export function toStored(days: AgendaDayHours[]): StoredDayHours[] {
  return days.map((day) => ({
    weekday: day.weekday,
    openMinute: day.closed ? null : timeToMinutes(day.open),
    closeMinute: day.closed ? null : timeToMinutes(day.close),
  }))
}

/** Horario de una fecha concreta. */
export const hoursForDate = (hours: AgendaDayHours[], date: string): AgendaDayHours =>
  hours.find((day) => day.weekday === weekdayOf(date)) ?? DEFAULT_HOURS[weekdayOf(date) - 1]
