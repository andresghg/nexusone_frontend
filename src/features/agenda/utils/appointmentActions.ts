import { checkStatusChange } from './appointmentStatus'
import type { AppointmentStatus, AppointmentView } from '../types/agenda'

export type StatusAction = { status: AppointmentStatus; label: string; destructive?: boolean }

const ACTIONS: StatusAction[] = [
  { status: 'completed', label: 'Marcar como atendida' },
  { status: 'no_show', label: 'Marcar "no asistió"' },
  { status: 'canceled', label: 'Cancelar cita', destructive: true },
  { status: 'scheduled', label: 'Reabrir' },
]

/** Los cambios de estado que se ofrecen para una cita: solo los que el servidor aceptaría ahora. */
export function availableStatusActions(appointment: Pick<AppointmentView, 'status' | 'startsAt'>, now: Date): StatusAction[] {
  return ACTIONS.filter((action) => checkStatusChange(appointment.status, action.status, new Date(appointment.startsAt), now).ok)
}

/** Solo una cita pendiente se puede editar; las cerradas se reabren primero. */
export const canEditAppointment = (appointment: Pick<AppointmentView, 'status'>) => appointment.status === 'scheduled'
