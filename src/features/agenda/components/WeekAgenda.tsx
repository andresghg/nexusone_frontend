import { AppLink } from '@/lib/router-adapter'
import { cn } from '@/lib/utils'
import type { AppointmentView } from '../types/agenda'
import { formatDateHeading, formatDayShort } from '../utils/agendaFormat'
import { AppointmentCard } from './AppointmentCard'
import type { CardHandlers } from './DayAgenda'

type Props = CardHandlers & {
  dates: string[] // los siete días, de lunes a domingo
  appointments: AppointmentView[]
  today: string
  locale: string
  /** Dirección de la vista del día para una fecha (el encabezado de cada día lleva a él). */
  dayHref: (date: string) => string
}

/**
 * Los siete días de la semana: una sección por día, en 1, 2 o 4 columnas según el ancho. Siete columnas dejarían las
 * tarjetas tan angostas que no se podría leer el título.
 * Una cita que cruza la medianoche se ubica en el día en que empieza.
 */
export function WeekAgenda({ dates, appointments, today, locale, dayHref, ...handlers }: Props) {
  const byDate = new Map<string, AppointmentView[]>(dates.map((date) => [date, []]))
  for (const appointment of appointments) byDate.get(appointment.date)?.push(appointment)

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {dates.map((date) => {
        const items = byDate.get(date) ?? []
        const isToday = date === today
        return (
          <section key={date} aria-label={formatDateHeading(date, locale)} className="min-w-0 space-y-2">
            <h3 className={cn('rounded-md px-2 py-1 text-sm font-medium', isToday ? 'bg-foreground text-background' : 'bg-muted')}>
              <AppLink href={dayHref(date)} className="block" aria-current={isToday ? 'date' : undefined}>
                {formatDayShort(date, locale)}
                {isToday && <span className="sr-only"> (hoy)</span>}
              </AppLink>
            </h3>
            {items.length === 0 ? (
              <p className="px-2 text-xs text-muted-foreground">Sin citas</p>
            ) : (
              <ul className="space-y-2">
                {items.map((appointment) => (
                  <li key={appointment.id}>
                    <AppointmentCard appointment={appointment} conflict={handlers.conflictIds.has(appointment.id)} canEdit={handlers.canEdit} now={handlers.now} compact onEdit={handlers.onEdit} onStatus={handlers.onStatus} onDelete={handlers.onDelete} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}
