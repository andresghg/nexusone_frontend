import { addDays, isValidDate } from '@/features/billing/utils/dates'
import { addMonths, monthGridDates, weekDates } from './agendaRange'

export type AgendaMode = 'dia' | 'semana' | 'mes'
/** undefined = todos los profesionales; 'none' = solo las citas sin profesional; si no, el id de un profesional. */
export type AgendaResource = string | 'none' | undefined
export type AgendaParams = { mode: AgendaMode; date: string; resource: AgendaResource }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

/** Lee la URL (?vista=semana&fecha=2026-11-28&profesional=sin). Cualquier valor inválido vuelve al valor por omisión. */
export function parseAgendaParams(
  raw: { vista?: string | string[]; fecha?: string | string[]; profesional?: string | string[] },
  today: string,
): AgendaParams {
  const view = first(raw.vista)
  const mode: AgendaMode = view === 'semana' || view === 'mes' ? view : 'dia'
  const date = first(raw.fecha)
  const professional = first(raw.profesional)
  return {
    mode,
    date: date && isValidDate(date) ? date : today,
    resource: professional === 'sin' ? 'none' : professional && UUID.test(professional) ? professional : undefined,
  }
}

/** Dirección de la agenda para esos parámetros; omite lo que es el valor por omisión para que las URL queden cortas. */
export function agendaHref(basePath: string, params: AgendaParams, today: string): string {
  const query = new URLSearchParams()
  if (params.mode !== 'dia') query.set('vista', params.mode)
  if (params.date !== today) query.set('fecha', params.date)
  if (params.resource) query.set('profesional', params.resource === 'none' ? 'sin' : params.resource)
  const text = query.toString()
  return text ? `${basePath}?${text}` : basePath
}

/**
 * Un día, una semana o un mes hacia adelante (+1) o hacia atrás (−1). Al cambiar de mes se cae en el día 1: así no
 * hay que decidir qué hacer con el 31 de enero + 1 mes, ni se arrastra un corrimiento al ir y volver.
 */
export const shiftDate = (date: string, mode: AgendaMode, direction: 1 | -1) =>
  mode === 'mes' ? addMonths(date, direction) : addDays(date, direction * (mode === 'dia' ? 1 : 7))

/** Fechas (ambas incluidas) que se listan: el día, la semana de lunes a domingo que lo contiene, o la grilla completa de su mes. */
export function rangeFor(mode: AgendaMode, date: string): { from: string; to: string } {
  if (mode === 'dia') return { from: date, to: date }
  if (mode === 'mes') {
    const grid = monthGridDates(date)
    return { from: grid[0], to: grid[grid.length - 1] }
  }
  const week = weekDates(date)
  return { from: week[0], to: week[6] }
}
