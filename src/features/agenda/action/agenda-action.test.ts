import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createAppointmentAction, createResourceAction, removeAppointmentAction, setAppointmentStatusAction, setResourceActiveAction,
  listRemindersAction, markReminderSentAction, saveAgendaHoursAction, saveReminderTemplateAction, unmarkReminderSentAction, updateAppointmentAction, updateResourceAction,
} from './agenda-action'

const { service, getAuthUserId, revalidatePath } = vi.hoisted(() => ({
  service: { create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), remove: vi.fn(), createResource: vi.fn(), updateResource: vi.fn(), setResourceActive: vi.fn(), saveHours: vi.fn(), listReminders: vi.fn(), markReminderSent: vi.fn(), unmarkReminderSent: vi.fn(), saveReminderTemplate: vi.fn() },
  getAuthUserId: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('../services/AgendaService', () => ({ agendaService: service }))
vi.mock('@/lib/supabase/get-user-id', () => ({ getAuthUserId }))
vi.mock('next/cache', () => ({ revalidatePath }))

const ORG = '11111111-1111-4111-8111-111111111111'
const ID = '33333333-3333-4333-8333-333333333333'
const PATH = '/dashboard/[slug]/gestion/agenda'
const appointmentInput = { organizationId: ORG, title: 'Control', date: '2026-11-28', time: '10:00', durationMinutes: 30 }
const resource = { id: ID, name: 'Ana', color: 'teal' as const, active: true }
let logged: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  for (const fn of Object.values(service)) fn.mockReset()
  revalidatePath.mockReset()
  getAuthUserId.mockReset().mockResolvedValue('user-1')
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => logged.mockRestore())

describe('createAppointmentAction / updateAppointmentAction', () => {
  it.each([
    ['crear', () => createAppointmentAction(appointmentInput), service.create, 'Cita agendada'],
    ['editar', () => updateAppointmentAction({ ...appointmentInput, appointmentId: ID }), service.update, 'Cita actualizada'],
  ] as const)('%s: con éxito devuelve el aviso y refresca la agenda', async (_name, run, fn, success) => {
    fn.mockResolvedValue({ appointment: {} })
    expect(await run()).toEqual({ error: '', success, conflicts: [] })
    expect(revalidatePath).toHaveBeenCalledWith(PATH, 'page')
  })

  it('pasa al servicio el usuario de la sesión y lo que mandó el formulario', async () => {
    service.create.mockResolvedValue({ appointment: {} })
    await createAppointmentAction({ ...appointmentInput, allowOverlap: true })
    expect(service.create).toHaveBeenCalledWith('user-1', { ...appointmentInput, allowOverlap: true })
  })

  it.each([
    ['crear', () => createAppointmentAction(appointmentInput), service.create],
    ['editar', () => updateAppointmentAction({ ...appointmentInput, appointmentId: ID }), service.update],
  ] as const)('%s: un cruce se devuelve sin éxito y SIN refrescar (no se guardó nada)', async (_name, run, fn) => {
    const conflicts = [{ id: 'x', title: 'Otra', startTime: '10:00', endTime: '11:00', resourceName: null }]
    fn.mockResolvedValue({ conflicts })
    expect(await run()).toEqual({ error: '', success: '', conflicts })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('un error del servicio llega tal cual y sin refrescar', async () => {
    service.create.mockResolvedValue({ error: 'El cliente no existe' })
    expect(await createAppointmentAction(appointmentInput)).toEqual({ error: 'El cliente no existe', success: '', conflicts: [] })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('sin sesión no llega al servicio', async () => {
    getAuthUserId.mockResolvedValue(undefined)
    expect(await createAppointmentAction(appointmentInput)).toEqual({ error: 'Sesión no válida', success: '', conflicts: [] })
    expect(service.create).not.toHaveBeenCalled()
  })

  it('un error inesperado se registra y la persona recibe un mensaje genérico, sin detalles', async () => {
    service.create.mockRejectedValue(new Error('password=secreto en la cadena de conexión'))
    const result = await createAppointmentAction(appointmentInput)
    expect(result).toEqual({ error: 'Ocurrió un error inesperado. Inténtalo de nuevo', success: '', conflicts: [] })
    expect(JSON.stringify(result)).not.toMatch(/secreto/)
    expect(logged).toHaveBeenCalled()
  })
})

describe('setAppointmentStatusAction / removeAppointmentAction', () => {
  const input = { organizationId: ORG, appointmentId: ID }

  it('cambiar el estado: éxito refresca; error no', async () => {
    service.setStatus.mockResolvedValue({ appointment: {} })
    expect(await setAppointmentStatusAction({ ...input, status: 'completed' })).toEqual({ error: '', success: 'Cita actualizada' })
    expect(service.setStatus).toHaveBeenCalledWith('user-1', { ...input, status: 'completed' })
    expect(revalidatePath).toHaveBeenCalledWith(PATH, 'page')

    revalidatePath.mockClear()
    service.setStatus.mockResolvedValue({ error: 'La cita aún no empieza' })
    expect(await setAppointmentStatusAction({ ...input, status: 'completed' })).toEqual({ error: 'La cita aún no empieza', success: '' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('eliminar: éxito refresca; error no', async () => {
    service.remove.mockResolvedValue({ ok: true })
    expect(await removeAppointmentAction(input)).toEqual({ error: '', success: 'Cita eliminada' })
    expect(revalidatePath).toHaveBeenCalledWith(PATH, 'page')

    revalidatePath.mockClear()
    service.remove.mockResolvedValue({ error: 'La cita no existe' })
    expect(await removeAppointmentAction(input)).toEqual({ error: 'La cita no existe', success: '' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it.each([
    ['estado', () => setAppointmentStatusAction({ ...input, status: 'canceled' }), service.setStatus],
    ['eliminar', () => removeAppointmentAction(input), service.remove],
  ] as const)('%s: sin sesión no llega al servicio, y un fallo inesperado da un mensaje genérico', async (_name, run, fn) => {
    getAuthUserId.mockResolvedValue(undefined)
    expect(await run()).toEqual({ error: 'Sesión no válida', success: '' })
    expect(fn).not.toHaveBeenCalled()

    getAuthUserId.mockResolvedValue('user-1')
    fn.mockRejectedValue(new Error('boom'))
    expect(await run()).toEqual({ error: 'Ocurrió un error inesperado. Inténtalo de nuevo', success: '' })
    expect(logged).toHaveBeenCalled()
  })
})

describe('acciones de profesionales', () => {
  it('crear devuelve el profesional y refresca', async () => {
    service.createResource.mockResolvedValue({ resource })
    expect(await createResourceAction({ organizationId: ORG, name: 'Ana', color: 'teal' })).toEqual({ error: '', success: 'Profesional agregado', resource })
    expect(service.createResource).toHaveBeenCalledWith('user-1', { organizationId: ORG, name: 'Ana', color: 'teal' })
    expect(revalidatePath).toHaveBeenCalledWith(PATH, 'page')
  })

  it('editar devuelve el profesional actualizado y refresca', async () => {
    service.updateResource.mockResolvedValue({ resource })
    expect(await updateResourceAction({ organizationId: ORG, resourceId: ID, name: 'Ana', color: 'teal' })).toEqual({ error: '', success: 'Profesional actualizado', resource })
    expect(revalidatePath).toHaveBeenCalledWith(PATH, 'page')
  })

  it('archivar y reactivar dicen lo que pasó', async () => {
    service.setResourceActive.mockResolvedValue({ resource: { ...resource, active: false } })
    expect((await setResourceActiveAction({ organizationId: ORG, resourceId: ID, active: false })).success).toBe('Profesional archivado')
    service.setResourceActive.mockResolvedValue({ resource })
    expect((await setResourceActiveAction({ organizationId: ORG, resourceId: ID, active: true })).success).toBe('Profesional reactivado')
  })

  it.each([
    ['crear', () => createResourceAction({ organizationId: ORG, name: 'Ana', color: 'teal' }), service.createResource],
    ['editar', () => updateResourceAction({ organizationId: ORG, resourceId: ID, name: 'Ana', color: 'teal' }), service.updateResource],
    ['archivar', () => setResourceActiveAction({ organizationId: ORG, resourceId: ID, active: false }), service.setResourceActive],
  ] as const)('%s: un error del servicio llega sin profesional y sin refrescar', async (_name, run, fn) => {
    fn.mockResolvedValue({ error: 'Ya existe un profesional activo con ese nombre' })
    expect(await run()).toEqual({ error: 'Ya existe un profesional activo con ese nombre', success: '', resource: null })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it.each([
    ['crear', () => createResourceAction({ organizationId: ORG, name: 'Ana', color: 'teal' }), service.createResource],
    ['editar', () => updateResourceAction({ organizationId: ORG, resourceId: ID, name: 'Ana', color: 'teal' }), service.updateResource],
    ['archivar', () => setResourceActiveAction({ organizationId: ORG, resourceId: ID, active: false }), service.setResourceActive],
  ] as const)('%s: sin sesión no llega al servicio y un fallo inesperado da un mensaje genérico', async (_name, run, fn) => {
    getAuthUserId.mockResolvedValue(undefined)
    expect(await run()).toEqual({ error: 'Sesión no válida', success: '', resource: null })
    expect(fn).not.toHaveBeenCalled()

    getAuthUserId.mockResolvedValue('user-1')
    fn.mockRejectedValue(new Error('boom'))
    expect(await run()).toEqual({ error: 'Ocurrió un error inesperado. Inténtalo de nuevo', success: '', resource: null })
  })
})

describe('saveAgendaHoursAction', () => {
  const hours = [{ weekday: 1, closed: false, open: '09:00', close: '18:00' }]
  const input = { organizationId: ORG, days: hours }

  it('con éxito devuelve el horario guardado y refresca la agenda', async () => {
    service.saveHours.mockResolvedValue({ hours })
    expect(await saveAgendaHoursAction(input)).toEqual({ error: '', success: 'Horario guardado', hours })
    expect(service.saveHours).toHaveBeenCalledWith('user-1', input)
    expect(revalidatePath).toHaveBeenCalledWith(PATH, 'page')
  })
  it('un error del servicio se devuelve tal cual y no refresca', async () => {
    service.saveHours.mockResolvedValue({ error: 'Deja al menos un día abierto' })
    expect(await saveAgendaHoursAction(input)).toEqual({ error: 'Deja al menos un día abierto', success: '', hours: null })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
  it('sin sesión no llama al servicio', async () => {
    getAuthUserId.mockResolvedValue(null)
    expect(await saveAgendaHoursAction(input)).toEqual({ error: 'Sesión no válida', success: '', hours: null })
    expect(service.saveHours).not.toHaveBeenCalled()
  })
  it('un fallo inesperado da un mensaje genérico y queda en el registro', async () => {
    service.saveHours.mockRejectedValue(new Error('boom'))
    expect(await saveAgendaHoursAction(input)).toEqual({ error: 'Ocurrió un error inesperado. Inténtalo de nuevo', success: '', hours: null })
    expect(logged).toHaveBeenCalled()
  })
})

describe('recordatorios', () => {
  const ids = { organizationId: ORG, appointmentId: '22222222-2222-4222-8222-222222222222' }

  describe('listRemindersAction', () => {
    const list = { range: 'manana', from: '2026-12-01', to: '2026-12-01', items: [], template: 'T', usesDefaultTemplate: true }
    it('devuelve la lista del servicio', async () => {
      service.listReminders.mockResolvedValue({ reminders: list })
      expect(await listRemindersAction({ organizationId: ORG, range: 'manana' })).toEqual({ error: '', reminders: list })
      expect(service.listReminders).toHaveBeenCalledWith('user-1', { organizationId: ORG, range: 'manana' })
    })
    it('un error del servicio se devuelve tal cual', async () => {
      service.listReminders.mockResolvedValue({ error: 'No tienes permisos para ver la agenda' })
      expect(await listRemindersAction({ organizationId: ORG, range: 'manana' })).toEqual({ error: 'No tienes permisos para ver la agenda', reminders: null })
    })
    it('sin sesión no llama al servicio', async () => {
      getAuthUserId.mockResolvedValue(null)
      expect(await listRemindersAction({ organizationId: ORG, range: 'manana' })).toEqual({ error: 'Sesión no válida', reminders: null })
      expect(service.listReminders).not.toHaveBeenCalled()
    })
    it('un fallo inesperado da un mensaje genérico', async () => {
      service.listReminders.mockRejectedValue(new Error('boom'))
      expect(await listRemindersAction({ organizationId: ORG, range: 'manana' })).toEqual({ error: 'Ocurrió un error inesperado. Inténtalo de nuevo', reminders: null })
      expect(logged).toHaveBeenCalled()
    })
  })

  describe.each([
    ['markReminderSentAction', markReminderSentAction, 'markReminderSent'],
    ['unmarkReminderSentAction', unmarkReminderSentAction, 'unmarkReminderSent'],
  ] as const)('%s', (_name, action, method) => {
    it('sin error devuelve vacío y no refresca la agenda', async () => {
      service[method].mockResolvedValue({ ok: true })
      expect(await action(ids)).toEqual({ error: '' })
      expect(service[method]).toHaveBeenCalledWith('user-1', ids)
      expect(revalidatePath).not.toHaveBeenCalled()
    })
    it('un error del servicio se devuelve tal cual', async () => {
      service[method].mockResolvedValue({ error: 'La cita no existe' })
      expect(await action(ids)).toEqual({ error: 'La cita no existe' })
    })
    it('sin sesión no llama al servicio', async () => {
      getAuthUserId.mockResolvedValue(null)
      expect(await action(ids)).toEqual({ error: 'Sesión no válida' })
      expect(service[method]).not.toHaveBeenCalled()
    })
  })

  describe('saveReminderTemplateAction', () => {
    it('al guardar avisa y devuelve la plantilla', async () => {
      service.saveReminderTemplate.mockResolvedValue({ template: 'Cita {fecha} {hora}', usesDefaultTemplate: false })
      expect(await saveReminderTemplateAction({ organizationId: ORG, template: 'Cita {fecha} {hora}' })).toEqual({ error: '', success: 'Mensaje guardado', template: 'Cita {fecha} {hora}', usesDefaultTemplate: false })
    })
    it('al volver al texto por defecto lo dice distinto', async () => {
      service.saveReminderTemplate.mockResolvedValue({ template: 'Por defecto', usesDefaultTemplate: true })
      expect(await saveReminderTemplateAction({ organizationId: ORG, template: null })).toMatchObject({ success: 'Mensaje restablecido', usesDefaultTemplate: true })
    })
    it('una plantilla rota devuelve el motivo y no guarda nada', async () => {
      service.saveReminderTemplate.mockResolvedValue({ error: 'El mensaje debe incluir {fecha} y {hora}' })
      expect(await saveReminderTemplateAction({ organizationId: ORG, template: 'x' })).toEqual({ error: 'El mensaje debe incluir {fecha} y {hora}', success: '', template: null, usesDefaultTemplate: false })
    })
    it('sin sesión no llama al servicio', async () => {
      getAuthUserId.mockResolvedValue(null)
      expect(await saveReminderTemplateAction({ organizationId: ORG, template: null })).toMatchObject({ error: 'Sesión no válida' })
      expect(service.saveReminderTemplate).not.toHaveBeenCalled()
    })
  })
})
