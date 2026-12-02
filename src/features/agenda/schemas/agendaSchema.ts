import z from 'zod'
import { isValidDate } from '@/features/billing/utils/dates'
import { MAX_DURATION_MINUTES, MAX_NOTES, MAX_RESOURCE_NAME, MAX_TITLE, MIN_DURATION_MINUTES, RESOURCE_COLORS } from '../constants'
import { APPOINTMENT_STATUSES } from '../types/agenda'

const organizationId = z.uuid({ error: 'Empresa inválida' })
const date = z.string().refine(isValidDate, { error: 'Fecha inválida' })

// Un identificador opcional: el formulario manda texto vacío o null cuando no hay nada elegido
const optionalId = z
  .union([z.uuid({ error: 'Identificador inválido' }), z.literal(''), z.null()])
  .optional()
  .transform((value) => value || null)

const appointmentFields = {
  organizationId,
  title: z.string({ error: 'Escribe un título' }).trim().min(1, { error: 'Escribe un título' }).max(MAX_TITLE, { error: `El título admite hasta ${MAX_TITLE} caracteres` }),
  date,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Hora inválida' }),
  durationMinutes: z
    .number({ error: 'Duración inválida' })
    .int({ error: 'Duración inválida' })
    .min(MIN_DURATION_MINUTES, { error: `La duración mínima es de ${MIN_DURATION_MINUTES} minutos` })
    .max(MAX_DURATION_MINUTES, { error: `La duración máxima es de ${MAX_DURATION_MINUTES / 60} horas` })
    .refine((value) => value % 5 === 0, { error: 'La duración va de 5 en 5 minutos' }),
  customerId: optionalId,
  contactName: z.string().trim().max(120, { error: 'El nombre admite hasta 120 caracteres' }).optional().default(''),
  resourceId: optionalId,
  notes: z.string().trim().max(MAX_NOTES, { error: `Las notas admiten hasta ${MAX_NOTES} caracteres` }).optional().default(''),
  /** Guardar aunque se cruce con otra cita (sobrecupo). Sin esto, un cruce se avisa y no se guarda. */
  allowOverlap: z.boolean().optional().default(false),
}

export const CreateAppointmentSchema = z.object(appointmentFields)
export const UpdateAppointmentSchema = z.object({ ...appointmentFields, appointmentId: z.uuid({ error: 'Cita inválida' }) })

export const SetAppointmentStatusSchema = z.object({
  organizationId,
  appointmentId: z.uuid({ error: 'Cita inválida' }),
  status: z.enum(APPOINTMENT_STATUSES, { error: 'Estado inválido' }),
})

export const AppointmentIdSchema = z.object({ organizationId, appointmentId: z.uuid({ error: 'Cita inválida' }) })

export const ListAppointmentsSchema = z.object({
  organizationId,
  from: date,
  to: date,
  resourceId: z.union([z.uuid(), z.literal('none')]).optional(), // 'none' = solo las que no tienen profesional
})

const resourceFields = {
  organizationId,
  name: z.string({ error: 'Escribe un nombre' }).trim().min(1, { error: 'Escribe un nombre' }).max(MAX_RESOURCE_NAME, { error: `El nombre admite hasta ${MAX_RESOURCE_NAME} caracteres` }),
  color: z.enum(RESOURCE_COLORS, { error: 'Color inválido' }),
}
export const CreateResourceSchema = z.object(resourceFields)
export const UpdateResourceSchema = z.object({ ...resourceFields, resourceId: z.uuid({ error: 'Profesional inválido' }) })
export const SetResourceActiveSchema = z.object({ organizationId, resourceId: z.uuid({ error: 'Profesional inválido' }), active: z.boolean() })

export type CreateAppointmentInput = z.input<typeof CreateAppointmentSchema>
export type UpdateAppointmentInput = z.input<typeof UpdateAppointmentSchema>
