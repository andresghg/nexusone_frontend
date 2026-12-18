'use client'

import { AlertTriangle, MoreHorizontal } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { DropdownMenu, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { STATUS_LABELS, type AppointmentStatus, type AppointmentView } from '../types/agenda'
import { ATTENTION, statusLook } from '../utils/agendaColors'
import { formatDuration } from '../utils/agendaFormat'
import { RESOURCE_DOT } from '../utils/resourceColors'
import { AppointmentMenuContent } from './AppointmentMenuContent'

type Props = {
  appointment: AppointmentView
  conflict: boolean
  canEdit: boolean
  now: Date
  /** En la vista de la semana las tarjetas son más compactas. */
  compact?: boolean
  onEdit: (appointment: AppointmentView) => void
  onStatus: (appointment: AppointmentView, status: AppointmentStatus) => void
  onDelete: (appointment: AppointmentView) => void
}


export function AppointmentCard({ appointment, conflict, canEdit, now, compact = false, onEdit, onStatus, onDelete }: Props) {
  const who = appointment.customerName ?? (appointment.contactName || null)
  const closed = appointment.status !== 'scheduled'
  const look = statusLook(appointment.status)
  const hasMenu = canEdit

  const menu = hasMenu && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Acciones de la cita ${appointment.title}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <AppointmentMenuContent appointment={appointment} canEdit={canEdit} now={now} onEdit={onEdit} onStatus={onStatus} onDelete={onDelete} />
    </DropdownMenu>
  )

  const details = (
    <div className="min-w-0 space-y-1">
      <p className={cn('font-medium', compact ? 'line-clamp-2' : 'truncate', appointment.status === 'canceled' && 'text-muted-foreground line-through')}>{appointment.title}</p>
      {who && <p className={cn('truncate text-muted-foreground', compact ? 'text-xs' : 'text-sm')}>{who}</p>}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {appointment.resourceName && appointment.resourceColor && (
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className={cn('size-2 rounded-full', RESOURCE_DOT[appointment.resourceColor])} />
            {appointment.resourceName}
          </span>
        )}
        {!compact && <span>{formatDuration(appointment.durationMinutes)}</span>}
        {closed && (
          <Badge variant="outline" className={look?.badge}>
            {STATUS_LABELS[appointment.status]}
          </Badge>
        )}
        {conflict && (
          <span className={cn('inline-flex items-center gap-1 font-medium', ATTENTION.text)}>
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
            Se cruza con otra cita
          </span>
        )}
      </div>
      {!compact && appointment.notes && <p className="line-clamp-2 text-xs text-muted-foreground">{appointment.notes}</p>}
    </div>
  )

  const frame = cn('rounded-lg border bg-card p-3', conflict && 'border-amber-500/60', look?.card)

  // Tarjeta compacta (semana): la hora arriba y el título con todo el ancho
  if (compact) {
    return (
      <article aria-label={`${appointment.startTime}, ${appointment.title}`} className={cn(frame, 'space-y-1.5')}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium tabular-nums">
            {appointment.startTime}
            <span className="font-normal text-muted-foreground">–{appointment.endTime}</span>
          </p>
          {menu}
        </div>
        {details}
      </article>
    )
  }

  // Tarjeta del día: la hora en una columna a la izquierda
  return (
    <article aria-label={`${appointment.startTime}, ${appointment.title}`} className={cn(frame, 'flex gap-3')}>
      <div className="w-12 shrink-0 text-sm tabular-nums">
        <p className="font-medium">{appointment.startTime}</p>
        <p className="text-xs text-muted-foreground">{appointment.endTime}</p>
      </div>
      <div className="min-w-0 flex-1">{details}</div>
      {menu}
    </article>
  )
}
