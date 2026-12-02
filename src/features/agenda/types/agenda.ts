import type { ResourceColor } from '../constants'

export const APPOINTMENT_STATUSES = ['scheduled', 'completed', 'canceled', 'no_show'] as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: 'Pendiente',
  completed: 'Atendida',
  canceled: 'Cancelada',
  no_show: 'No asistió',
}

export type Resource = { id: string; name: string; color: ResourceColor; active: boolean }

/** Una cita lista para mostrar: la fecha y las horas ya vienen en la zona de la empresa. */
export type AppointmentView = {
  id: string
  title: string
  status: AppointmentStatus
  notes: string
  contactName: string // nombre libre, cuando no es un cliente registrado
  customerId: string | null
  customerName: string | null
  resourceId: string | null
  resourceName: string | null
  resourceColor: ResourceColor | null
  startsAt: string // ISO (UTC)
  endsAt: string
  date: string // YYYY-MM-DD, del inicio, en la zona de la empresa
  startTime: string // HH:MM
  endTime: string
  durationMinutes: number
}

export type ConflictView = { id: string; title: string; startTime: string; endTime: string; resourceName: string | null }
