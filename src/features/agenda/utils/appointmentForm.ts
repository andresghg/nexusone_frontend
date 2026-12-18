import { MAX_DURATION_MINUTES } from '../constants'
import type { AppointmentView } from '../types/agenda'

export type AppointmentFormValues = {
  title: string
  date: string
  time: string
  durationMinutes: number
  customerId: string | null
  contactName: string
  contactPhone: string
  resourceId: string | null
  notes: string
}

export const DURATION_CHOICES = [15, 30, 45, 60, 90, 120] as const

/** Las duraciones a ofrecer: las habituales y, si la cita ya tiene otra (por ejemplo 50 min), esa también. */
export function durationOptions(current?: number): number[] {
  const options: number[] = [...DURATION_CHOICES]
  if (current && !options.includes(current) && current >= 5 && current <= MAX_DURATION_MINUTES) options.push(current)
  return options.sort((a, b) => a - b)
}

/** Hora redondeada hacia arriba a la media hora siguiente: 10:07 → 10:30, 10:30 → 10:30, 23:45 → 23:59. */
export function nextHalfHour(time: string): string {
  const [hours, minutes] = time.split(':').map(Number)
  const total = hours * 60 + minutes
  const rounded = Math.ceil(total / 30) * 30
  if (rounded >= 24 * 60) return '23:59'
  return `${String(Math.floor(rounded / 60)).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`
}

/** Valores iniciales para una cita nueva: el día que se está viendo y una hora razonable. */
export function newAppointmentValues(date: string, today: string, nowTime: string, resourceId: string | null): AppointmentFormValues {
  return {
    title: '',
    date,
    // Hoy: la próxima media hora; otro día: la hora de apertura habitual
    time: date === today ? nextHalfHour(nowTime) : '09:00',
    durationMinutes: 30,
    customerId: null,
    contactName: '',
    contactPhone: '',
    resourceId,
    notes: '',
  }
}

export function valuesFromAppointment(a: AppointmentView): AppointmentFormValues {
  return {
    title: a.title,
    date: a.date,
    time: a.startTime,
    durationMinutes: a.durationMinutes,
    customerId: a.customerId,
    contactName: a.contactName,
    contactPhone: a.contactPhone,
    resourceId: a.resourceId,
    notes: a.notes,
  }
}
