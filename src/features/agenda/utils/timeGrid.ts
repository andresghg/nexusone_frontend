import type { AgendaDayHours, AppointmentView } from '../types/agenda'
import { hoursForDate, DEFAULT_HOURS, timeToMinutes } from './workingHours'

/** Alto de una hora en la grilla, en píxeles. */
export const HOUR_HEIGHT = 56
export const PX_PER_MINUTE = HOUR_HEIGHT / 60
/** Al hacer clic en un hueco, la cita nueva empieza en el cuarto de hora más cercano hacia atrás. */
export const SLOT_MINUTES = 15
/** Una cita muy corta se dibuja al menos así de alta, para poder leerla y tocarla. */
export const MIN_BLOCK_PX = 22

export type GridRange = { start: number; end: number } // minutos desde las 00:00; siempre horas completas

/** Cuándo se dibuja una cita dentro de SU día (una que cruza la medianoche se corta en las 24:00). */
export function appointmentSpan(appointment: Pick<AppointmentView, 'startTime' | 'durationMinutes'>): { start: number; end: number } {
  const start = timeToMinutes(appointment.startTime) ?? 0
  return { start, end: Math.min(1440, start + Math.max(appointment.durationMinutes, 1)) }
}

/**
 * Las horas que muestra la grilla: el horario de atención de los días que se ven, más lo que haga falta para que NINGUNA
 * cita quede oculta. Siempre en horas completas y de al menos una hora.
 * Si todos los días visibles están cerrados (por ejemplo, el domingo), se usa el rango de la semana para no dejar la grilla vacía.
 */
export function gridRange(hours: AgendaDayHours[], dates: string[], appointments: Pick<AppointmentView, 'startTime' | 'durationMinutes'>[]): GridRange {
  const opens = (days: AgendaDayHours[]) => days.filter((day) => !day.closed).map((day) => ({ start: timeToMinutes(day.open) ?? 0, end: timeToMinutes(day.close) ?? 1440 }))
  let spans = opens(dates.map((date) => hoursForDate(hours, date)))
  if (spans.length === 0) spans = opens(hours)
  if (spans.length === 0) spans = opens(DEFAULT_HOURS)
  for (const appointment of appointments) spans.push(appointmentSpan(appointment))

  const start = Math.floor(Math.min(...spans.map((s) => s.start)) / 60) * 60
  const end = Math.min(1440, Math.ceil(Math.max(...spans.map((s) => s.end)) / 60) * 60)
  return end - start >= 60 ? { start, end } : { start, end: Math.min(1440, start + 60) } // al menos una hora
}

export type PlacedAppointment<T> = { appointment: T; start: number; end: number; column: number; columns: number }

/**
 * Reparte las citas de un día en columnas para que las que se cruzan queden lado a lado, sin taparse.
 * Cada grupo de citas encadenadas por cruces se reparte entre tantas columnas como cruces simultáneos haya.
 */
export function layoutColumn<T extends Pick<AppointmentView, 'startTime' | 'durationMinutes' | 'id'>>(appointments: T[]): PlacedAppointment<T>[] {
  const items = appointments
    .map((appointment) => ({ appointment, ...appointmentSpan(appointment) }))
    .sort((a, b) => a.start - b.start || b.end - a.end || a.appointment.id.localeCompare(b.appointment.id))

  const placed: PlacedAppointment<T>[] = []
  let cluster: PlacedAppointment<T>[] = []
  let columnEnds: number[] = []
  let clusterEnd = 0

  const closeCluster = () => {
    for (const item of cluster) item.columns = columnEnds.length
    placed.push(...cluster)
    cluster = []
    columnEnds = []
  }

  for (const item of items) {
    if (cluster.length > 0 && item.start >= clusterEnd) closeCluster()
    let column = columnEnds.findIndex((end) => end <= item.start)
    if (column === -1) column = columnEnds.length
    columnEnds[column] = item.end
    clusterEnd = cluster.length === 0 ? item.end : Math.max(clusterEnd, item.end)
    cluster.push({ ...item, column, columns: 1 })
  }
  closeCluster()
  return placed
}

/** Tramos del día que quedan fuera del horario de atención (para sombrearlos), dentro del rango que se ve. */
export function closedBands(day: AgendaDayHours, range: GridRange): { start: number; end: number }[] {
  if (day.closed) return [{ start: range.start, end: range.end }]
  const open = timeToMinutes(day.open) ?? 0
  const close = timeToMinutes(day.close) ?? 1440
  const bands: { start: number; end: number }[] = []
  if (open > range.start) bands.push({ start: range.start, end: Math.min(open, range.end) })
  if (close < range.end) bands.push({ start: Math.max(close, range.start), end: range.end })
  return bands
}

/** Posición vertical (px) de un minuto del día dentro de la grilla. */
export const minuteToPx = (minute: number, range: GridRange) => (minute - range.start) * PX_PER_MINUTE

/** Del punto donde se hizo clic (px desde el borde de arriba de la columna) a "HH:MM", en pasos de cuarto de hora. */
export function offsetToTime(offsetPx: number, range: GridRange): string {
  const raw = range.start + Math.floor(offsetPx / PX_PER_MINUTE / SLOT_MINUTES) * SLOT_MINUTES
  const minute = Math.min(Math.max(raw, range.start), range.end - SLOT_MINUTES)
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}

/** Cuánto se corre hacia la derecha cada cita escalonada, en % del ancho de la columna. */
const CASCADE_STEP = 16
/** Lo mínimo del ancho que debe quedarle a la última cita escalonada. */
const CASCADE_MIN_WIDTH = 45

/**
 * Dónde cae una cita dentro de su columna, en % del ancho.
 * - "split" (vista del día, ancha): las citas que se cruzan se reparten el ancho a partes iguales.
 * - "cascade" (semana, angosta): a partir de dos cruzadas, cada una se corre un poco a la derecha y la de más adelante
 *   tapa la parte final de la anterior; así todas conservan un ancho legible en vez de quedar en una franja.
 */
export function blockBox(column: number, columns: number, mode: 'split' | 'cascade'): { left: number; width: number } {
  if (mode === 'split' || columns <= 1) return { left: (column / columns) * 100, width: 100 / columns }
  const step = Math.min(CASCADE_STEP, (100 - CASCADE_MIN_WIDTH) / (columns - 1))
  return { left: column * step, width: 100 - column * step }
}

/**
 * Dónde queda el INICIO de una cita al moverla `deltaY` píxeles: en cuartos de hora y dentro de la grilla. Nunca más
 * abajo de lo que permite que termine antes de las 24:00 (una cita que cruza la medianoche no se puede arrastrar).
 */
export function movedStartMinute(startMinute: number, deltaY: number, durationMinutes: number, range: GridRange): number {
  const snapped = Math.round((startMinute + deltaY / PX_PER_MINUTE) / SLOT_MINUTES) * SLOT_MINUTES
  const latest = Math.max(range.start, Math.min(range.end - SLOT_MINUTES, 1440 - durationMinutes))
  return Math.min(Math.max(snapped, range.start), latest)
}

/** El desplazamiento (px) que deja el inicio de la cita justo en un cuarto de hora: lo que se dibuja mientras se arrastra. */
export const snapDeltaY = (startMinute: number, deltaY: number, durationMinutes: number, range: GridRange) =>
  (movedStartMinute(startMinute, deltaY, durationMinutes, range) - startMinute) * PX_PER_MINUTE

const toTime = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`

export type DropResult = { date: string; time: string; endTime: string }

/**
 * A qué día y hora se movió una cita al soltarla. Devuelve null si no hay nada que hacer: soltada fuera de las columnas
 * (se cancela) o en el mismo lugar donde estaba.
 */
export function dropTarget(input: {
  fromDate: string
  startMinute: number
  durationMinutes: number
  deltaY: number
  overDate: string | null
  range: GridRange
}): DropResult | null {
  if (!input.overDate) return null
  const start = movedStartMinute(input.startMinute, input.deltaY, input.durationMinutes, input.range)
  if (input.overDate === input.fromDate && start === input.startMinute) return null
  return { date: input.overDate, time: toTime(start), endTime: toTime(start + input.durationMinutes) }
}
