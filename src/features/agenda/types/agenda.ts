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
  contactPhone: string // teléfono libre, cuando no es un cliente registrado (el de un cliente se lee de su ficha)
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

/** La agenda de hoy en una mirada, para el panel de inicio (el día y las horas, en la zona de la empresa). */
export type AgendaToday = {
  date: string // YYYY-MM-DD
  total: number // citas que empiezan hoy, de cualquier estado
  scheduled: number
  completed: number
  canceled: number
  noShow: number
  pastOpen: number // pendientes que ya terminaron y nadie cerró (atendida, cancelada o no asistió)
  /** La cita pendiente en curso o la próxima de hoy; null si ya no queda ninguna. */
  next: { title: string; startTime: string; endTime: string; resourceName: string | null; who: string | null; inProgress: boolean } | null
}

export type ConflictView = { id: string; title: string; startTime: string; endTime: string; resourceName: string | null }

/** Horario de atención de un día. `weekday`: 1 = lunes … 7 = domingo. Si está cerrado, `open` y `close` se ignoran. */
export type AgendaDayHours = { weekday: number; closed: boolean; open: string; close: string }

/** Una cita pendiente que toca recordar, con su mensaje de WhatsApp ya armado. */
export type ReminderItem = {
  appointmentId: string
  date: string
  startTime: string
  endTime: string
  title: string
  /** A quién se le avisa: el cliente registrado o, si no lo es, el nombre libre de la cita. */
  who: string | null
  resourceName: string | null
  /** 'ok': hay un teléfono que sirve; 'missing': la cita no tiene teléfono; 'invalid': tiene uno que WhatsApp no podría usar. */
  phoneStatus: 'ok' | 'missing' | 'invalid'
  /** De dónde salió el teléfono. */
  phoneFrom: 'cliente' | 'cita' | null
  message: string
  /** Enlace que abre WhatsApp con el mensaje escrito; null si no hay un teléfono que sirva. */
  link: string | null
  /** Ya se avisó para la hora actual de la cita (ISO) y quién lo marcó. */
  sentAt: string | null
  sentByName: string | null
  /** Se avisó antes, pero la cita cambió de hora: hay que avisar de nuevo. */
  rescheduled: boolean
}

export type ReminderList = { range: string; from: string; to: string; items: ReminderItem[]; template: string; usesDefaultTemplate: boolean }
