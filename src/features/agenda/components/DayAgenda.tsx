import { CalendarPlus } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import type { AppointmentView } from '../types/agenda'
import { AppointmentCard } from './AppointmentCard'

export type CardHandlers = {
  conflictIds: ReadonlySet<string>
  canEdit: boolean
  now: Date
  onEdit: (appointment: AppointmentView) => void
  onStatus: Parameters<typeof AppointmentCard>[0]['onStatus']
  onDelete: (appointment: AppointmentView) => void
}

type Props = CardHandlers & {
  appointments: AppointmentView[]
  onCreate: () => void
}

/** Las citas de un día, una bajo otra, en orden de hora. */
export function DayAgenda({ appointments, onCreate, canEdit, ...handlers }: Props) {
  if (appointments.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-6">
        <p className="font-medium">No hay citas este día</p>
        <p className="text-sm text-muted-foreground">Cuando agendes una, aparecerá aquí en orden de hora.</p>
        {canEdit && (
          <Button variant="outline" onClick={onCreate}>
            <CalendarPlus aria-hidden /> Agendar una cita
          </Button>
        )}
      </div>
    )
  }

  return (
    <ul aria-label="Citas del día" className="space-y-2">
      {appointments.map((appointment) => (
        <li key={appointment.id}>
          <AppointmentCard appointment={appointment} conflict={handlers.conflictIds.has(appointment.id)} canEdit={canEdit} now={handlers.now} onEdit={handlers.onEdit} onStatus={handlers.onStatus} onDelete={handlers.onDelete} />
        </li>
      ))}
    </ul>
  )
}
