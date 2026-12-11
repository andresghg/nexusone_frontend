import { CalendarPlus } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import type { AgendaDayHours, AppointmentView } from '../types/agenda'
import { AppointmentCard } from './AppointmentCard'
import { TimeGrid } from './TimeGrid'

export type CardHandlers = {
  conflictIds: ReadonlySet<string>
  canEdit: boolean
  now: Date
  onEdit: (appointment: AppointmentView) => void
  onStatus: Parameters<typeof AppointmentCard>[0]['onStatus']
  onDelete: (appointment: AppointmentView) => void
}

type Props = CardHandlers & {
  date: string
  appointments: AppointmentView[]
  hours: AgendaDayHours[]
  today: string
  nowTime: string
  locale: string
  onCreate: () => void
  onCreateAt: (date: string, time: string) => void
  onMove: (appointment: AppointmentView, date: string, time: string) => void
}

/** Las citas de un día sobre las horas del día. Un día sin citas lo dice, y la grilla sigue ahí para agendar en un hueco. */
export function DayAgenda({ date, appointments, hours, today, nowTime, locale, onCreate, onCreateAt, onMove, ...handlers }: Props) {
  return (
    <div className="space-y-3">
      {appointments.length === 0 && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
          <p className="font-medium">No hay citas este día</p>
          <p className="text-sm text-muted-foreground">Cuando agendes una, aparecerá aquí en orden de hora.</p>
          {handlers.canEdit && (
            <Button variant="outline" onClick={onCreate}>
              <CalendarPlus aria-hidden /> Agendar una cita
            </Button>
          )}
        </div>
      )}
      <TimeGrid dates={[date]} hours={hours} appointments={appointments} today={today} nowTime={nowTime} locale={locale} onCreateAt={onCreateAt} onMove={onMove} {...handlers} />
    </div>
  )
}
