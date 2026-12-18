import type { AgendaDayHours, AppointmentView } from '../types/agenda'
import type { CardHandlers } from './DayAgenda'
import { TimeGrid } from './TimeGrid'

type Props = CardHandlers & {
  dates: string[] // los siete días, de lunes a domingo
  appointments: AppointmentView[]
  hours: AgendaDayHours[]
  today: string
  nowTime: string
  locale: string
  /** Dirección de la vista del día para una fecha (el encabezado de cada día lleva a él). */
  dayHref: (date: string) => string
  onCreateAt: (date: string, time: string) => void
  onMove: (appointment: AppointmentView, date: string, time: string) => void
}

/**
 * Los siete días de la semana, uno al lado del otro sobre las mismas horas. En una pantalla angosta la grilla se
 * desplaza hacia el lado en vez de apretar las columnas hasta que no se lea nada.
 */
export function WeekAgenda({ dates, ...props }: Props) {
  return <TimeGrid dates={dates} {...props} />
}
