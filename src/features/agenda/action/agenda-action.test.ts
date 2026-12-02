import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createAppointmentAction, createResourceAction, removeAppointmentAction, setAppointmentStatusAction, setResourceActiveAction,
  updateAppointmentAction, updateResourceAction,
} from './agenda-action'

const { service, getAuthUserId, revalidatePath } = vi.hoisted(() => ({
  service: { create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), remove: vi.fn(), createResource: vi.fn(), updateResource: vi.fn(), setResourceActive: vi.fn() },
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
