import 'server-only'
import { and, asc, eq, gt, inArray, isNull, lt, ne, sql } from 'drizzle-orm'
import { db } from '@/db'
import { agendaResources, appointments, customers } from '@/db/schema'
import type { ResourceColor } from '../constants'
import type { AppointmentStatus, Resource } from '../types/agenda'

/** Una cita tal como está guardada, con el nombre del cliente y del profesional ya unidos. */
export type AppointmentRow = {
  id: string
  organizationId: string
  resourceId: string | null
  customerId: string | null
  title: string
  contactName: string | null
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
  notes: string | null
  startsAt: Date
  endsAt: Date
  createdBy: string
}
export type AppointmentPatch = Omit<NewAppointment, 'organizationId' | 'createdBy'>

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
}

const selection = {
  id: appointments.id,
  organizationId: appointments.organizationId,
  resourceId: appointments.resourceId,
  customerId: appointments.customerId,
  title: appointments.title,
  contactName: appointments.contactName,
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
}

export const agendaRepository: IAgendaRepository = new AgendaRepository()
