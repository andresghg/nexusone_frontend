import 'server-only'
import { billingSettingsRepository, type IBillingSettingsRepository } from '@/features/billing/services/BillingSettingsRepository'
import { DEFAULT_BILLING_SETTINGS } from '@/features/billing/types/billing'
import { todayInTimezone } from '@/features/billing/utils/dates'
import { accessService, type IAccessResolver } from '@/features/organization/services/AccessService'
import type { Permission } from '@/types/navigation'
import type { z } from 'zod'
import type { ResourceColor } from '../constants'
import {
  AppointmentIdSchema,
  CreateAppointmentSchema,
  CreateResourceSchema,
  ListAppointmentsSchema,
  ListRemindersSchema,
  SaveReminderTemplateSchema,
  SaveHoursSchema,
  SetAppointmentStatusSchema,
  SetResourceActiveSchema,
  UpdateAppointmentSchema,
  UpdateResourceSchema,
} from '../schemas/agendaSchema'
import type { AgendaDayHours, AgendaToday, AppointmentView, ConflictView, ReminderItem, ReminderList, Resource } from '../types/agenda'
import { checkStatusChange } from '../utils/appointmentStatus'
import { rangeBoundsUtc } from '../utils/agendaRange'
import { conflictingIds, findOverlaps, type Slot } from '../utils/overlaps'
import { DEFAULT_REMINDER_TEMPLATE, formatReminderDate, NO_RESOURCE_TEXT, renderTemplate } from '../utils/reminderTemplate'
import { reminderDates } from '../utils/reminderWindow'
import { whatsappLink, whatsappNumber } from '../utils/whatsapp'
import { fromStored, toStored } from '../utils/workingHours'
import { localToUtc, utcToLocal } from '../utils/zonedTime'
import { agendaRepository, type AppointmentRow, type IAgendaRepository, type ReminderRow } from './AgendaRepository'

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
      contactPhone: row.contactPhone ?? '',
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

  /** Cómo va el día de hoy (el de la empresa): cuántas citas, cómo van y cuál sigue. Para el panel de inicio. */
  async todaySummary(userId: string, organizationId: string): Promise<AgendaToday | null> {
    const ctx = await this.context(userId, organizationId, 'gestion.agenda.read')
    if (!ctx) return null

    const now = this.now()
    const today = todayInTimezone(now, ctx.timezone)
    const bounds = rangeBoundsUtc(today, today, ctx.timezone)
    if (!bounds.ok) return null

    // findRange trae también las que empezaron ayer y siguen hoy: aquí solo cuentan las que empiezan hoy
    const rows = (await this.agenda.findRange(ctx.organizationId, bounds.startsAt, bounds.endsAt, undefined)).filter(
      (row) => row.startsAt >= bounds.startsAt,
    )
    const count = (status: AppointmentRow['status']) => rows.filter((row) => row.status === status).length

    const open = rows.filter((row) => row.status === 'scheduled') // ya vienen ordenadas por hora de inicio
    const upcoming = open.find((row) => row.endsAt > now)
    return {
      date: today,
      total: rows.length,
      scheduled: open.length,
      completed: count('completed'),
      canceled: count('canceled'),
      noShow: count('no_show'),
      pastOpen: open.filter((row) => row.endsAt <= now).length,
      next: upcoming
        ? {
            title: upcoming.title,
            startTime: utcToLocal(upcoming.startsAt, ctx.timezone).time,
            endTime: utcToLocal(upcoming.endsAt, ctx.timezone).time,
            resourceName: upcoming.resourceName,
            who: upcoming.customerName ?? (upcoming.contactName?.trim() || null),
            inProgress: upcoming.startsAt <= now,
          }
        : null,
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
        contactPhone: data.customerId ? null : data.contactPhone || null, // y su teléfono también: se lee de la ficha del cliente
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
        contactPhone: data.customerId ? null : data.contactPhone || null,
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

  // ---- Horario de atención ----

  /** Los 7 días del horario, siempre completos: una empresa que nunca lo configuró recibe el horario por defecto. */
  async getHours(userId: string, organizationId: string): Promise<{ hours: AgendaDayHours[] } | Failure> {
    const ctx = await this.context(userId, organizationId, 'gestion.agenda.read')
    if (!ctx) return { error: NO_READ }
    return { hours: fromStored(await this.agenda.findHours(ctx.organizationId)) }
  }

  async saveHours(userId: string, input: unknown): Promise<{ hours: AgendaDayHours[] } | Failure> {
    const parsed = SaveHoursSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }

    const days = [...parsed.data.days].sort((a, b) => a.weekday - b.weekday)
    try {
      await this.agenda.replaceHours(ctx.organizationId, toStored(days))
    } catch (error) {
      console.error('[agenda] no se pudo guardar el horario', error)
      return { error: SAVE_FAILED }
    }
    return { hours: fromStored(await this.agenda.findHours(ctx.organizationId)) }
  }

  // ---- Recordatorios (asistidos por WhatsApp) ----

  private toReminder(row: ReminderRow, ctx: Context, template: string, company: string): ReminderItem {
    const start = utcToLocal(row.startsAt, ctx.timezone)
    const end = utcToLocal(row.endsAt, ctx.timezone)
    const fromCustomer = row.customerId !== null
    const rawPhone = fromCustomer ? row.customerPhone : row.contactPhone
    const number = whatsappNumber(rawPhone)
    const who = row.customerName ?? (row.contactName || null)
    const message = renderTemplate(template, {
      cliente: who ?? '',
      fecha: formatReminderDate(start.date, ctx.locale),
      hora: start.time,
      profesional: row.resourceName ?? NO_RESOURCE_TEXT,
      empresa: company,
    })
    // Solo vale el aviso hecho para la hora actual de la cita: si se reprogramó, hay que avisar de nuevo
    const sentForThisTime = row.sentAt !== null && row.sentStartsAt !== null && row.sentStartsAt.getTime() === row.startsAt.getTime()
    return {
      appointmentId: row.id,
      date: start.date,
      startTime: start.time,
      endTime: end.time,
      title: row.title,
      who,
      resourceName: row.resourceName,
      phoneStatus: number ? 'ok' : rawPhone?.trim() ? 'invalid' : 'missing',
      phoneFrom: rawPhone?.trim() ? (fromCustomer ? 'cliente' : 'cita') : null,
      message,
      link: number ? whatsappLink(number, message) : null,
      sentAt: sentForThisTime ? row.sentAt!.toISOString() : null,
      sentByName: sentForThisTime ? row.sentByName : null,
      rescheduled: row.sentAt !== null && !sentForThisTime,
    }
  }

  /** Las citas pendientes de hoy (las que aún no empiezan) o de los próximos días, con su mensaje de WhatsApp ya armado. */
  async listReminders(userId: string, input: unknown): Promise<{ reminders: ReminderList } | Failure> {
    const parsed = ListRemindersSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.read')
    if (!ctx) return { error: NO_READ }

    const { from, to } = reminderDates(parsed.data.range, utcToLocal(this.now(), ctx.timezone).date)
    const bounds = rangeBoundsUtc(from, to, ctx.timezone)
    if (!bounds.ok) return { error: bounds.error }
    // "Hoy" son las que faltan por llegar: avisar de una cita que ya empezó no sirve
    const startsAt = parsed.data.range === 'hoy' ? this.now() : bounds.startsAt

    const [rows, company, stored] = await Promise.all([
      this.agenda.findReminderCandidates(ctx.organizationId, startsAt, bounds.endsAt),
      this.agenda.findOrganizationName(ctx.organizationId),
      this.agenda.findReminderTemplate(ctx.organizationId),
    ])
    const template = stored ?? DEFAULT_REMINDER_TEMPLATE
    return { reminders: { range: parsed.data.range, from, to, items: rows.map((row) => this.toReminder(row, ctx, template, company)), template, usesDefaultTemplate: stored === null } }
  }

  /** Deja constancia de que se avisó la cita. Es la acción de quien envía el mensaje: pide permiso de modificar. */
  async markReminderSent(userId: string, input: unknown): Promise<{ ok: true } | Failure> {
    const parsed = AppointmentIdSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }
    const result = await this.agenda.markReminderSent(ctx.organizationId, parsed.data.appointmentId, userId)
    if (result === 'missing') return { error: MISSING }
    if (result === 'not_scheduled') return { error: 'Solo se avisa una cita pendiente' }
    return { ok: true }
  }

  /** Quita la marca de "avisada" (por si no se llegó a enviar el mensaje). */
  async unmarkReminderSent(userId: string, input: unknown): Promise<{ ok: true } | Failure> {
    const parsed = AppointmentIdSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }
    if (!(await this.agenda.findById(ctx.organizationId, parsed.data.appointmentId))) return { error: MISSING }
    await this.agenda.clearReminder(ctx.organizationId, parsed.data.appointmentId)
    return { ok: true }
  }

  /** La plantilla del mensaje y si es la de fábrica. */
  async getReminderTemplate(userId: string, organizationId: string): Promise<{ template: string; usesDefaultTemplate: boolean } | Failure> {
    const ctx = await this.context(userId, organizationId, 'gestion.agenda.read')
    if (!ctx) return { error: NO_READ }
    const stored = await this.agenda.findReminderTemplate(ctx.organizationId)
    return { template: stored ?? DEFAULT_REMINDER_TEMPLATE, usesDefaultTemplate: stored === null }
  }

  /** Guarda la plantilla (ya validada) o, con null, vuelve al texto por defecto. */
  async saveReminderTemplate(userId: string, input: unknown): Promise<{ template: string; usesDefaultTemplate: boolean } | Failure> {
    const parsed = SaveReminderTemplateSchema.safeParse(input)
    if (!parsed.success) return { error: firstError(parsed.error) }
    const ctx = await this.context(userId, parsed.data.organizationId, 'gestion.agenda.write')
    if (!ctx) return { error: NO_WRITE }
    const template = parsed.data.template === null ? null : parsed.data.template.trim()
    try {
      await this.agenda.saveReminderTemplate(ctx.organizationId, template)
    } catch (error) {
      console.error('[agenda] no se pudo guardar la plantilla del recordatorio', error)
      return { error: SAVE_FAILED }
    }
    return { template: template ?? DEFAULT_REMINDER_TEMPLATE, usesDefaultTemplate: template === null }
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
