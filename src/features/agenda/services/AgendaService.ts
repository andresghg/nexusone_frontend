import 'server-only'
import { billingSettingsRepository, type IBillingSettingsRepository } from '@/features/billing/services/BillingSettingsRepository'
import { DEFAULT_BILLING_SETTINGS } from '@/features/billing/types/billing'
import { accessService, type IAccessResolver } from '@/features/organization/services/AccessService'
import type { Permission } from '@/types/navigation'
import type { z } from 'zod'
import type { ResourceColor } from '../constants'
import {
  AppointmentIdSchema,
  CreateAppointmentSchema,
  CreateResourceSchema,
  ListAppointmentsSchema,
  SetAppointmentStatusSchema,
  SetResourceActiveSchema,
  UpdateAppointmentSchema,
  UpdateResourceSchema,
} from '../schemas/agendaSchema'
import type { AppointmentView, ConflictView, Resource } from '../types/agenda'
import { checkStatusChange } from '../utils/appointmentStatus'
import { rangeBoundsUtc } from '../utils/agendaRange'
import { conflictingIds, findOverlaps, type Slot } from '../utils/overlaps'
import { localToUtc, utcToLocal } from '../utils/zonedTime'
import { agendaRepository, type AppointmentRow, type IAgendaRepository } from './AgendaRepository'

const NO_READ = 'No tienes permisos para ver la agenda'
const NO_WRITE = 'No tienes permisos para modificar la agenda'
const MISSING = 'La cita no existe'
const SAVE_FAILED = 'No se pudo guardar. Inténtalo de nuevo'
const DUPLICATE_RESOURCE = 'Ya existe un profesional activo con ese nombre'

type Context = { organizationId: string; timezone: string; locale: string }
type Failure = { error: string }

export type SaveOutcome = { appointment: AppointmentView } | { conflicts: ConflictView[] } | Failure
export type ListOutcome = { timezone: string; locale: string; appointments: AppointmentView[]; conflictIds: string[] } | Failure

const firstError = (error: z.ZodError) => error.issues[0]?.message ?? 'Datos inválidos'
const slotOf = (row: AppointmentRow): Slot => ({ id: row.id, startsAt: row.startsAt, endsAt: row.endsAt, resourceId: row.resourceId, status: row.status })
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export class AgendaService {
  constructor(
    private readonly agenda: IAgendaRepository,
    private readonly settings: IBillingSettingsRepository,
    private readonly access: IAccessResolver,
    private readonly now: () => Date = () => new Date(),
  ) {}

  // ¿Puede esta persona hacer esto en esta empresa? Además da la zona horaria con que se interpretan fechas y horas.
  private async context(userId: string, organizationId: string, permission: Permission): Promise<Context | null> {
    const access = await this.access.authorize(userId, organizationId, permission)
    if (!access) return null
    const settings = (await this.settings.find(access.organizationId)) ?? DEFAULT_BILLING_SETTINGS
    return { organizationId: access.organizationId, timezone: settings.timezone, locale: settings.locale }
  }

  private toView(row: AppointmentRow, timezone: string): AppointmentView {
    const start = utcToLocal(row.startsAt, timezone)
    const end = utcToLocal(row.endsAt, timezone)
    return {
      id: row.id,
      title: row.title,
      status: row.status,
      notes: row.notes ?? '',
      contactName: row.contactName ?? '',
      customerId: row.customerId,
      customerName: row.customerName,
      resourceId: row.resourceId,
      resourceName: row.resourceName,
      resourceColor: row.resourceColor,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      date: start.date,
      startTime: start.time,
      endTime: end.time,
      durationMinutes: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
    }
  }

  private conflictViews(rows: AppointmentRow[], timezone: string): ConflictView[] {
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      startTime: utcToLocal(row.startsAt, timezone).time,
      endTime: utcToLocal(row.endsAt, timezone).time,
      resourceName: row.resourceName,
    }))
  }

  /** Las citas de un rango de fechas (ambas incluidas, hasta 42 días), con las que se cruzan marcadas. */
  async list(userId: string, input: unknown): Promise<ListOutcome> {
    const parsed = ListAppointmentsSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.read')
    if (!ctx) return { error: NO_READ }

    const bounds = rangeBoundsUtc(parsed.data.from, parsed.data.to, ctx.timezone)
    if (!bounds.ok) return { error: bounds.error }

    const rows = await this.agenda.findRange(ctx.organizationId, bounds.startsAt, bounds.endsAt, parsed.data.resourceId)
    return {
      timezone: ctx.timezone,
      locale: ctx.locale,
      appointments: rows.map((row) => this.toView(row, ctx.timezone)),
      conflictIds: [...conflictingIds(rows.map(slotOf))],
    }
  }

  /** Crea una cita. Si se cruza con otra, devuelve los cruces y NO la guarda, salvo que se pida guardar igual. */
  async create(userId: string, input: unknown): Promise<SaveOutcome> {
    const parsed = CreateAppointmentSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const data = parsed.data
    const ctx = await this.context(userId, data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }

    const startsAt = localToUtc(data.date, data.time, ctx.timezone)
    const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000)

    const invalid = await this.checkReferences(ctx.organizationId, data.customerId, data.resourceId, null)
    if (invalid) return { error: invalid }

    if (!data.allowOverlap) {
      const conflicts = await this.overlapsFor(ctx, { startsAt, endsAt, resourceId: data.resourceId })
      if (conflicts.length > 0) return { conflicts: this.conflictViews(conflicts, ctx.timezone) }
    }

    try {
      const row = await this.agenda.insert({
        organizationId: ctx.organizationId,
        resourceId: data.resourceId,
        customerId: data.customerId,
        title: data.title,
        contactName: data.customerId ? null : data.contactName || null, // con cliente registrado, el nombre libre sobra
        notes: data.notes || null,
        startsAt,
        endsAt,
        createdBy: userId,
      })
      return { appointment: this.toView(row, ctx.timezone) }
    } catch (error) {
      console.error('[agenda] no se pudo crear la cita', error)
      return { error: SAVE_FAILED }
    }
  }

  /** Edita o reprograma una cita pendiente. Las cerradas se reabren primero. */
  async update(userId: string, input: unknown): Promise<SaveOutcome> {
    const parsed = UpdateAppointmentSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const data = parsed.data
    const ctx = await this.context(userId, data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }

    const existing = await this.agenda.findById(ctx.organizationId, data.appointmentId)
    if (!existing) return { error: MISSING }
    if (existing.status !== 'scheduled') return { error: 'Reabre la cita para poder editarla' }

    const startsAt = localToUtc(data.date, data.time, ctx.timezone)
    const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000)

    const invalid = await this.checkReferences(ctx.organizationId, data.customerId, data.resourceId, existing)
    if (invalid) return { error: invalid }

    if (!data.allowOverlap) {
      const conflicts = await this.overlapsFor(ctx, { id: existing.id, startsAt, endsAt, resourceId: data.resourceId })
      if (conflicts.length > 0) return { conflicts: this.conflictViews(conflicts, ctx.timezone) }
    }

    try {
      const row = await this.agenda.update(ctx.organizationId, existing.id, {
        resourceId: data.resourceId,
        customerId: data.customerId,
        title: data.title,
        contactName: data.customerId ? null : data.contactName || null,
        notes: data.notes || null,
        startsAt,
        endsAt,
      })
      return row ? { appointment: this.toView(row, ctx.timezone) } : { error: MISSING }
    } catch (error) {
      console.error('[agenda] no se pudo actualizar la cita', error)
      return { error: SAVE_FAILED }
    }
  }

  async setStatus(userId: string, input: unknown): Promise<{ appointment: AppointmentView } | Failure> {
    const parsed = SetAppointmentStatusSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }

    const existing = await this.agenda.findById(ctx.organizationId, parsed.data.appointmentId)
    if (!existing) return { error: MISSING }
    const change = checkStatusChange(existing.status, parsed.data.status, existing.startsAt, this.now())
    if (!change.ok) return { error: change.error }

    const row = await this.agenda.setStatus(ctx.organizationId, existing.id, parsed.data.status)
    return row ? { appointment: this.toView(row, ctx.timezone) } : { error: MISSING }
  }

  async remove(userId: string, input: unknown): Promise<{ ok: true } | Failure> {
    const parsed = AppointmentIdSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }
    return (await this.agenda.remove(ctx.organizationId, parsed.data.appointmentId)) ? { ok: true } : { error: MISSING }
  }

  // ---- Profesionales ----

  async listResources(userId: string, organizationId: string, includeInactive = false): Promise<{ resources: Resource[] } | Failure> {
    const ctx = await this.context(userId, organizationId, 'gestion.agenda.read')
    if (!ctx) return { error: NO_READ }
    return { resources: await this.agenda.findResources(ctx.organizationId, includeInactive) }
  }

  async createResource(userId: string, input: unknown): Promise<{ resource: Resource } | Failure> {
    const parsed = CreateResourceSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }

    if (await this.nameTaken(ctx.organizationId, parsed.data.name)) return { error: DUPLICATE_RESOURCE }
    try {
      return { resource: await this.agenda.insertResource(ctx.organizationId, parsed.data.name, parsed.data.color as ResourceColor) }
    } catch (error) {
      // Dos personas creando el mismo nombre a la vez: lo frena el índice único de la base
      console.error('[agenda] no se pudo crear el profesional', error)
      return { error: DUPLICATE_RESOURCE }
    }
  }

  async updateResource(userId: string, input: unknown): Promise<{ resource: Resource } | Failure> {
    const parsed = UpdateResourceSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }

    const existing = await this.agenda.findResource(ctx.organizationId, parsed.data.resourceId)
    if (!existing) return { error: 'El profesional no existe' }
    if (existing.active && (await this.nameTaken(ctx.organizationId, parsed.data.name, existing.id))) return { error: DUPLICATE_RESOURCE }
    try {
      const resource = await this.agenda.updateResource(ctx.organizationId, existing.id, parsed.data.name, parsed.data.color as ResourceColor)
      return resource ? { resource } : { error: 'El profesional no existe' }
    } catch (error) {
      console.error('[agenda] no se pudo actualizar el profesional', error)
      return { error: DUPLICATE_RESOURCE }
    }
  }

  /** Archiva o reactiva un profesional. Sus citas se conservan. */
  async setResourceActive(userId: string, input: unknown): Promise<{ resource: Resource } | Failure> {
    const parsed = SetResourceActiveSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }

    const existing = await this.agenda.findResource(ctx.organizationId, parsed.data.resourceId)
    if (!existing) return { error: 'El profesional no existe' }
    if (parsed.data.active && !existing.active && (await this.nameTaken(ctx.organizationId, existing.name, existing.id))) {
      return { error: 'No se puede reactivar: ya hay un profesional activo con ese nombre' }
    }
    try {
      const resource = await this.agenda.setResourceActive(ctx.organizationId, existing.id, parsed.data.active)
      return resource ? { resource } : { error: 'El profesional no existe' }
    } catch (error) {
      console.error('[agenda] no se pudo cambiar el estado del profesional', error)
      return { error: SAVE_FAILED }
    }
  }

  // ---- Reglas compartidas ----

  private async nameTaken(organizationId: string, name: string, exceptId?: string) {
    const active = await this.agenda.findResources(organizationId, false)
    return active.some((resource) => resource.id !== exceptId && sameName(resource.name, name))
  }

  // Cliente y profesional deben ser de ESTA empresa; un profesional archivado no se puede asignar de nuevo
  // (pero una cita que ya lo tenía puede conservarlo al editarse).
  private async checkReferences(organizationId: string, customerId: string | null, resourceId: string | null, existing: AppointmentRow | null) {
    if (customerId && !(await this.agenda.customerExists(organizationId, customerId))) return 'El cliente no existe'
    if (resourceId && resourceId !== existing?.resourceId) {
      const resource = await this.agenda.findResource(organizationId, resourceId)
      if (!resource) return 'El profesional no existe'
      if (!resource.active) return 'El profesional está archivado'
    }
    return null
  }

  private async overlapsFor(ctx: Context, candidate: { id?: string; startsAt: Date; endsAt: Date; resourceId: string | null }) {
    const rows = await this.agenda.findOverlapCandidates(ctx.organizationId, candidate.startsAt, candidate.endsAt, candidate.resourceId, candidate.id)
    const hits = new Set(findOverlaps(candidate, rows.map(slotOf)).map((slot) => slot.id)) // misma regla pura que usa la pantalla
    return rows.filter((row) => hits.has(row.id))
  }
}

export const agendaService = new AgendaService(agendaRepository, billingSettingsRepository, accessService)
