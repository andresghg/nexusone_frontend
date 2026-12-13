import * as z from 'zod'
import { isValidDate } from '@/features/billing/utils/dates'
import { MAX_DURATION_MINUTES, MAX_NOTES, MAX_RESOURCE_NAME, MAX_TITLE, MIN_DURATION_MINUTES, RESOURCE_COLORS } from '../constants'
import { APPOINTMENT_STATUSES } from '../types/agenda'
import { validateTemplate } from '../utils/reminderTemplate'
import { REMINDER_RANGES } from '../utils/reminderWindow'
import { HOURS_STEP_MINUTES, timeToMinutes } from '../utils/workingHours'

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
  contactPhone: z.string().trim().max(30, { error: 'El teléfono admite hasta 30 caracteres' }).optional().default(''),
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

const dayHours = z
  .object({
    weekday: z.number({ error: 'Día inválido' }).int({ error: 'Día inválido' }).min(1, { error: 'Día inválido' }).max(7, { error: 'Día inválido' }),
    closed: z.boolean({ error: 'Día inválido' }),
    open: z.string({ error: 'Hora inválida' }),
    close: z.string({ error: 'Hora inválida' }),
  })
  .superRefine((day, ctx) => {
    if (day.closed) return
    const open = timeToMinutes(day.open)
    const close = timeToMinutes(day.close)
    if (open === null || close === null) return void ctx.addIssue({ code: 'custom', message: 'Hora inválida' })
    if (open >= 1440) return void ctx.addIssue({ code: 'custom', message: 'Hora de apertura inválida' })
    if (open % HOURS_STEP_MINUTES !== 0 || close % HOURS_STEP_MINUTES !== 0) return void ctx.addIssue({ code: 'custom', message: `Las horas van de ${HOURS_STEP_MINUTES} en ${HOURS_STEP_MINUTES} minutos` })
    if (close <= open) ctx.addIssue({ code: 'custom', message: 'La hora de cierre debe ser posterior a la de apertura' })
  })

export const SaveHoursSchema = z.object({
  organizationId,
  days: z
    .array(dayHours)
    .length(7, { error: 'Faltan días en el horario' })
    .refine((days) => new Set(days.map((day) => day.weekday)).size === 7, { error: 'Cada día de la semana debe aparecer una vez' })
    .refine((days) => days.some((day) => !day.closed), { error: 'Deja al menos un día abierto' }),
})
export type SaveHoursInput = z.input<typeof SaveHoursSchema>

export const ListRemindersSchema = z.object({
  organizationId,
  range: z.enum(REMINDER_RANGES, { error: 'Rango inválido' }),
})

/** `template: null` = volver al texto por defecto. Una plantilla se guarda solo si pasa validateTemplate. */
export const SaveReminderTemplateSchema = z.object({
  organizationId,
  template: z
    .string({ error: 'Escribe el mensaje' })
    .nullable()
    .superRefine((value, ctx) => {
      if (value === null) return
      const check = validateTemplate(value)
      if (!check.ok) ctx.addIssue({ code: 'custom', message: check.error })
    }),
})
export type SaveReminderTemplateInput = z.input<typeof SaveReminderTemplateSchema>
export type ListRemindersInput = z.input<typeof ListRemindersSchema>
