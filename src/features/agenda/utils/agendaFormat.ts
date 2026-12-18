const utcNoon = (date: string) => new Date(`${date}T12:00:00Z`) // las fechas de calendario se formatean en UTC: ninguna zona las corre de día

const safe = (locale: string, options: Intl.DateTimeFormatOptions, date: string) => {
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(utcNoon(date))
  } catch {
    return date // idioma desconocido: se muestra la fecha tal cual en vez de fallar
  }
}

/** "sábado, 28 de noviembre de 2026" */
export const formatDateHeading = (date: string, locale: string) => safe(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, date)

/** "sáb 28" para el encabezado de una columna de la semana. */
export const formatDayShort = (date: string, locale: string) => safe(locale, { weekday: 'short', day: 'numeric' }, date)

/** "23 al 29 de noviembre de 2026", o con ambos meses si la semana cruza de uno a otro. */
export function formatWeekRange(from: string, to: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).formatRange(utcNoon(from), utcNoon(to))
  } catch {
    return `${from} – ${to}`
  }
}

/** "noviembre de 2026" para el encabezado de la vista del mes. */
export const formatMonthHeading = (date: string, locale: string) => safe(locale, { month: 'long', year: 'numeric' }, date)

/** "lun" para la cabecera de una columna de la grilla del mes. */
export const formatWeekdayShort = (date: string, locale: string) => safe(locale, { weekday: 'short' }, date)

/** 45 → "45 min", 60 → "1 h", 90 → "1 h 30 min". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Cuándo se avisó una cita, en la hora de la empresa: "9 dic, 14:05". */
export function formatSentAt(iso: string, timezone: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timezone }).format(new Date(iso)).replace(/\.(?=\s|,|$)/g, '')
  } catch {
    return iso
  }
}
