import 'server-only'
import { and, asc, eq, gt, gte, inArray, isNull, lt, ne, sql } from 'drizzle-orm'
import { db } from '@/db'
import { agendaHours, agendaResources, agendaSettings, appointmentReminders, appointments, customers, organizations, profiles } from '@/db/schema'
import type { ResourceColor } from '../constants'
import type { AppointmentStatus, Resource } from '../types/agenda'
import type { StoredDayHours } from '../utils/workingHours'

/** Una cita tal como está guardada, con el nombre del cliente y del profesional ya unidos. */
export type AppointmentRow = {
  id: string
  organizationId: string
  resourceId: string | null
  customerId: string | null
  title: string
  contactName: string | null
  contactPhone: string | null
  notes: string | null
  startsAt: Date
  endsAt: Date
  status: AppointmentStatus
  customerName: string | null
  resourceName: string | null
  resourceColor: ResourceColor | null
}

export type NewAppointment = {
  organizationId: string
  resourceId: string | null
  customerId: string | null
  title: string
  contactName: string | null
  contactPhone: string | null
  notes: string | null
  startsAt: Date
  endsAt: Date
  createdBy: string
}
export type AppointmentPatch = Omit<NewAppointment, 'organizationId' | 'createdBy'>

/** Una cita pendiente con lo necesario para recordarla: los teléfonos y si ya se avisó. */
export type ReminderRow = {
  id: string
  customerId: string | null
  title: string
  contactName: string | null
  contactPhone: string | null
  customerName: string | null
  customerPhone: string | null
  resourceName: string | null
  startsAt: Date
  endsAt: Date
  sentAt: Date | null
  /** La hora que tenía la cita cuando se avisó. */
  sentStartsAt: Date | null
  sentByName: string | null
}

export type MarkReminderResult = 'ok' | 'missing' | 'not_scheduled'

/** Filtro por profesional: un id, "none" (las que no tienen) o undefined (todas). */
export type ResourceFilter = string | 'none' | undefined

export interface IAgendaRepository {
  findRange(organizationId: string, startsAt: Date, endsAt: Date, resource: ResourceFilter): Promise<AppointmentRow[]>
  findById(organizationId: string, appointmentId: string): Promise<AppointmentRow | undefined>
  /** Citas pendientes del mismo profesional (o sin profesional) que se pisan con el tramo. */
  findOverlapCandidates(organizationId: string, startsAt: Date, endsAt: Date, resourceId: string | null, excludeId?: string): Promise<AppointmentRow[]>
  insert(data: NewAppointment): Promise<AppointmentRow>
  update(organizationId: string, appointmentId: string, patch: AppointmentPatch): Promise<AppointmentRow | undefined>
  setStatus(organizationId: string, appointmentId: string, status: AppointmentStatus): Promise<AppointmentRow | undefined>
  remove(organizationId: string, appointmentId: string): Promise<boolean>
  customerExists(organizationId: string, customerId: string): Promise<boolean>

  findResources(organizationId: string, includeInactive: boolean): Promise<Resource[]>
  findResource(organizationId: string, resourceId: string): Promise<Resource | undefined>
  insertResource(organizationId: string, name: string, color: ResourceColor): Promise<Resource>
  updateResource(organizationId: string, resourceId: string, name: string, color: ResourceColor): Promise<Resource | undefined>
  setResourceActive(organizationId: string, resourceId: string, active: boolean): Promise<Resource | undefined>

  /** Horario guardado de la empresa: vacío si nunca lo configuró. */
  findHours(organizationId: string): Promise<StoredDayHours[]>
  /** Reemplaza el horario completo (los 7 días) en una sola operación: o se guarda todo o nada. */
  replaceHours(organizationId: string, days: StoredDayHours[]): Promise<void>

  /** Citas pendientes que empiezan en el tramo, con teléfonos y el aviso guardado (si lo hay), en orden de hora. */
  findReminderCandidates(organizationId: string, startsAt: Date, endsAt: Date): Promise<ReminderRow[]>
  findOrganizationName(organizationId: string): Promise<string>
  /** Deja constancia de que se avisó la cita (con su hora actual). Avisar otra vez solo actualiza el registro. */
  markReminderSent(organizationId: string, appointmentId: string, userId: string): Promise<MarkReminderResult>
  clearReminder(organizationId: string, appointmentId: string): Promise<void>
  /** Plantilla guardada del mensaje; null = la empresa no la cambió. */
  findReminderTemplate(organizationId: string): Promise<string | null>
  saveReminderTemplate(organizationId: string, template: string | null): Promise<void>
}

const selection = {
  id: appointments.id,
  organizationId: appointments.organizationId,
  resourceId: appointments.resourceId,
  customerId: appointments.customerId,
  title: appointments.title,
  contactName: appointments.contactName,
  contactPhone: appointments.contactPhone,
  notes: appointments.notes,
  startsAt: appointments.startsAt,
  endsAt: appointments.endsAt,
  status: appointments.status,
  customerName: customers.name,
  resourceName: agendaResources.name,
  resourceColor: agendaResources.color,
}

type Joined = Omit<AppointmentRow, 'status' | 'resourceColor'> & { status: string; resourceColor: string | null }
const toRow = (row: Joined): AppointmentRow => ({ ...row, status: row.status as AppointmentStatus, resourceColor: row.resourceColor as ResourceColor | null })
const toResource = (row: { id: string; name: string; color: string; active: boolean }): Resource => ({ ...row, color: row.color as ResourceColor })

// Las uniones son por (empresa, id): un cliente o profesional de otra empresa jamás aparece
const base = () =>
  db
    .select(selection)
    .from(appointments)
    .leftJoin(customers, and(eq(customers.organizationId, appointments.organizationId), eq(customers.id, appointments.customerId)))
    .leftJoin(agendaResources, and(eq(agendaResources.organizationId, appointments.organizationId), eq(agendaResources.id, appointments.resourceId)))

const resourceMatch = (resource: ResourceFilter) => (resource === undefined ? undefined : resource === 'none' ? isNull(appointments.resourceId) : eq(appointments.resourceId, resource))

class AgendaRepository implements IAgendaRepository {
  async findRange(organizationId: string, startsAt: Date, endsAt: Date, resource: ResourceFilter) {
    // Una cita pertenece al rango si se pisa con él (una que empieza el día anterior y termina dentro también cuenta)
    const rows = await base()
      .where(and(eq(appointments.organizationId, organizationId), lt(appointments.startsAt, endsAt), gt(appointments.endsAt, startsAt), resourceMatch(resource)))
      .orderBy(asc(appointments.startsAt), asc(appointments.id))
    return rows.map(toRow)
  }

  async findById(organizationId: string, appointmentId: string) {
    const [row] = await base().where(and(eq(appointments.organizationId, organizationId), eq(appointments.id, appointmentId)))
    return row ? toRow(row) : undefined
  }

  async findOverlapCandidates(organizationId: string, startsAt: Date, endsAt: Date, resourceId: string | null, excludeId?: string) {
    const rows = await base()
      .where(
        and(
          eq(appointments.organizationId, organizationId),
          eq(appointments.status, 'scheduled'),
          lt(appointments.startsAt, endsAt),
          gt(appointments.endsAt, startsAt),
          resourceId === null ? isNull(appointments.resourceId) : eq(appointments.resourceId, resourceId),
          excludeId ? ne(appointments.id, excludeId) : undefined,
        ),
      )
      .orderBy(asc(appointments.startsAt))
    return rows.map(toRow)
  }

  async insert(data: NewAppointment) {
    const [created] = await db.insert(appointments).values(data).returning({ id: appointments.id })
    return (await this.findById(data.organizationId, created.id))!
  }

  async update(organizationId: string, appointmentId: string, patch: AppointmentPatch) {
    const updated = await db
      .update(appointments)
      .set({ ...patch, updatedAt: sql`now()` })
      .where(and(eq(appointments.organizationId, organizationId), eq(appointments.id, appointmentId)))
      .returning({ id: appointments.id })
    return updated.length > 0 ? this.findById(organizationId, appointmentId) : undefined
  }

  async setStatus(organizationId: string, appointmentId: string, status: AppointmentStatus) {
    const updated = await db
      .update(appointments)
      .set({ status, updatedAt: sql`now()` })
      .where(and(eq(appointments.organizationId, organizationId), eq(appointments.id, appointmentId)))
      .returning({ id: appointments.id })
    return updated.length > 0 ? this.findById(organizationId, appointmentId) : undefined
  }

  async remove(organizationId: string, appointmentId: string) {
    const deleted = await db.delete(appointments).where(and(eq(appointments.organizationId, organizationId), eq(appointments.id, appointmentId))).returning({ id: appointments.id })
    return deleted.length > 0
  }

  async customerExists(organizationId: string, customerId: string) {
    const rows = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.organizationId, organizationId), eq(customers.id, customerId)))
    return rows.length > 0
  }

  async findResources(organizationId: string, includeInactive: boolean) {
    const rows = await db
      .select({ id: agendaResources.id, name: agendaResources.name, color: agendaResources.color, active: agendaResources.active })
      .from(agendaResources)
      .where(and(eq(agendaResources.organizationId, organizationId), includeInactive ? undefined : inArray(agendaResources.active, [true])))
      .orderBy(asc(agendaResources.name), asc(agendaResources.id))
    return rows.map(toResource)
  }

  async findResource(organizationId: string, resourceId: string) {
    const [row] = await db
      .select({ id: agendaResources.id, name: agendaResources.name, color: agendaResources.color, active: agendaResources.active })
      .from(agendaResources)
      .where(and(eq(agendaResources.organizationId, organizationId), eq(agendaResources.id, resourceId)))
    return row ? toResource(row) : undefined
  }

  async insertResource(organizationId: string, name: string, color: ResourceColor) {
    const [row] = await db.insert(agendaResources).values({ organizationId, name, color }).returning({ id: agendaResources.id, name: agendaResources.name, color: agendaResources.color, active: agendaResources.active })
    return toResource(row)
  }

  async updateResource(organizationId: string, resourceId: string, name: string, color: ResourceColor) {
    const [row] = await db
      .update(agendaResources)
      .set({ name, color })
      .where(and(eq(agendaResources.organizationId, organizationId), eq(agendaResources.id, resourceId)))
      .returning({ id: agendaResources.id, name: agendaResources.name, color: agendaResources.color, active: agendaResources.active })
    return row ? toResource(row) : undefined
  }

  async setResourceActive(organizationId: string, resourceId: string, active: boolean) {
    const [row] = await db
      .update(agendaResources)
      .set({ active })
      .where(and(eq(agendaResources.organizationId, organizationId), eq(agendaResources.id, resourceId)))
      .returning({ id: agendaResources.id, name: agendaResources.name, color: agendaResources.color, active: agendaResources.active })
    return row ? toResource(row) : undefined
  }

  async findHours(organizationId: string) {
    return db
      .select({ weekday: agendaHours.weekday, openMinute: agendaHours.openMinute, closeMinute: agendaHours.closeMinute })
      .from(agendaHours)
      .where(eq(agendaHours.organizationId, organizationId))
      .orderBy(asc(agendaHours.weekday))
  }

  async replaceHours(organizationId: string, days: StoredDayHours[]) {
    await db.transaction(async (tx) => {
      await tx.delete(agendaHours).where(eq(agendaHours.organizationId, organizationId))
      await tx.insert(agendaHours).values(days.map((day) => ({ organizationId, weekday: day.weekday, openMinute: day.openMinute, closeMinute: day.closeMinute })))
    })
  }

  async findReminderCandidates(organizationId: string, startsAt: Date, endsAt: Date) {
    return db
      .select({
        id: appointments.id,
        customerId: appointments.customerId,
        title: appointments.title,
        contactName: appointments.contactName,
        contactPhone: appointments.contactPhone,
        customerName: customers.name,
        customerPhone: customers.phone,
        resourceName: agendaResources.name,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        sentAt: appointmentReminders.sentAt,
        sentStartsAt: appointmentReminders.startsAt,
        sentByName: profiles.fullName,
      })
      .from(appointments)
      .leftJoin(customers, and(eq(customers.organizationId, appointments.organizationId), eq(customers.id, appointments.customerId)))
      .leftJoin(agendaResources, and(eq(agendaResources.organizationId, appointments.organizationId), eq(agendaResources.id, appointments.resourceId)))
      .leftJoin(appointmentReminders, and(eq(appointmentReminders.organizationId, appointments.organizationId), eq(appointmentReminders.appointmentId, appointments.id)))
      .leftJoin(profiles, eq(profiles.id, appointmentReminders.sentBy))
      .where(and(eq(appointments.organizationId, organizationId), eq(appointments.status, 'scheduled'), gte(appointments.startsAt, startsAt), lt(appointments.startsAt, endsAt)))
      .orderBy(asc(appointments.startsAt), asc(appointments.id))
  }

  async findOrganizationName(organizationId: string) {
    const [row] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, organizationId))
    return row?.name ?? ''
  }

  async markReminderSent(organizationId: string, appointmentId: string, userId: string): Promise<MarkReminderResult> {
    const [appointment] = await db
      .select({ startsAt: appointments.startsAt, status: appointments.status })
      .from(appointments)
      .where(and(eq(appointments.organizationId, organizationId), eq(appointments.id, appointmentId)))
    if (!appointment) return 'missing'
    if (appointment.status !== 'scheduled') return 'not_scheduled'
    await db
      .insert(appointmentReminders)
      .values({ appointmentId, organizationId, startsAt: appointment.startsAt, sentBy: userId })
      .onConflictDoUpdate({ target: appointmentReminders.appointmentId, set: { startsAt: appointment.startsAt, sentBy: userId, sentAt: sql`now()` } })
    return 'ok'
  }

  async clearReminder(organizationId: string, appointmentId: string) {
    await db.delete(appointmentReminders).where(and(eq(appointmentReminders.organizationId, organizationId), eq(appointmentReminders.appointmentId, appointmentId)))
  }

  async findReminderTemplate(organizationId: string) {
    const [row] = await db.select({ template: agendaSettings.reminderTemplate }).from(agendaSettings).where(eq(agendaSettings.organizationId, organizationId))
    return row?.template ?? null
  }

  async saveReminderTemplate(organizationId: string, template: string | null) {
    await db
      .insert(agendaSettings)
      .values({ organizationId, reminderTemplate: template })
      .onConflictDoUpdate({ target: agendaSettings.organizationId, set: { reminderTemplate: template, updatedAt: sql`now()` } })
  }
}

export const agendaRepository: IAgendaRepository = new AgendaRepository()
