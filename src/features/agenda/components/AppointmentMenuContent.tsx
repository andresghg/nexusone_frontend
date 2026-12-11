'use client'

import { Pencil, Trash2 } from 'lucide-react'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/shared/components/ui/dropdown-menu'
import type { AppointmentStatus, AppointmentView } from '../types/agenda'
import { availableStatusActions, canEditAppointment } from '../utils/appointmentActions'

type Props = {
  appointment: AppointmentView
  canEdit: boolean
  now: Date
  onEdit: (appointment: AppointmentView) => void
  onStatus: (appointment: AppointmentView, status: AppointmentStatus) => void
  onDelete: (appointment: AppointmentView) => void
  /** Al cerrarse el menú Radix devuelve el foco al disparador; la grilla lo redirige a su botón real. */
  onCloseAutoFocus?: (event: Event) => void
}

/** Las acciones de una cita (editar, cambiar su estado, eliminar): el mismo menú en la tarjeta y en la grilla. */
export function AppointmentMenuContent({ appointment, canEdit, now, onEdit, onStatus, onDelete, onCloseAutoFocus }: Props) {
  const statusActions = canEdit ? availableStatusActions(appointment, now) : []
  const editable = canEdit && canEditAppointment(appointment)
  return (
    <DropdownMenuContent align="end" onCloseAutoFocus={onCloseAutoFocus}>
      {editable && (
        <DropdownMenuItem onSelect={() => onEdit(appointment)}>
          <Pencil aria-hidden /> Editar
        </DropdownMenuItem>
      )}
      {statusActions.map((action) => (
        <DropdownMenuItem key={action.status} variant={action.destructive ? 'destructive' : 'default'} onSelect={() => onStatus(appointment, action.status)}>
          {action.label}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onSelect={() => onDelete(appointment)}>
        <Trash2 aria-hidden /> Eliminar
      </DropdownMenuItem>
    </DropdownMenuContent>
  )
}
