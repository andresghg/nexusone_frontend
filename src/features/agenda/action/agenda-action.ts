'use server'

import { revalidatePath } from 'next/cache'
import { getAuthUserId } from '@/lib/supabase/get-user-id'
import type { AppointmentStatus, ConflictView, Resource } from '../types/agenda'
import { agendaService } from '../services/AgendaService'
import type { CreateAppointmentInput, UpdateAppointmentInput } from '../schemas/agendaSchema'

const AGENDA_PATH = '/dashboard/[slug]/gestion/agenda'
const GENERIC = 'Ocurrió un error inesperado. Inténtalo de nuevo'

export type AppointmentActionResult = { error: string; success: string; conflicts: ConflictView[] }
export type SimpleActionResult = { error: string; success: string }
export type ResourceActionResult = { error: string; success: string; resource: Resource | null }

const fail = (error: string): AppointmentActionResult => ({ error, success: '', conflicts: [] })

// Cada acción: sesión → servicio (que valida y autoriza) → refrescar la agenda. Los detalles de un error inesperado
// quedan en el registro del servidor; la persona recibe un mensaje genérico.
async function run<T>(task: (userId: string) => Promise<T>, onError: (message: string) => T): Promise<T> {
  const userId = await getAuthUserId()
  if (!userId) return onError('Sesión no válida')
  try {
    return await task(userId)
  } catch (error) {
    console.error('[agenda] error inesperado', error)
    return onError(GENERIC)
  }
}

export async function createAppointmentAction(input: CreateAppointmentInput): Promise<AppointmentActionResult> {
  return run(async (userId) => {
    const result = await agendaService.create(userId, input)
    if ('error' in result) return fail(result.error)
    if ('conflicts' in result) return { error: '', success: '', conflicts: result.conflicts }
    revalidatePath(AGENDA_PATH, 'page')
    return { error: '', success: 'Cita agendada', conflicts: [] }
  }, fail)
}

export async function updateAppointmentAction(input: UpdateAppointmentInput): Promise<AppointmentActionResult> {
  return run(async (userId) => {
    const result = await agendaService.update(userId, input)
    if ('error' in result) return fail(result.error)
    if ('conflicts' in result) return { error: '', success: '', conflicts: result.conflicts }
    revalidatePath(AGENDA_PATH, 'page')
    return { error: '', success: 'Cita actualizada', conflicts: [] }
  }, fail)
}

export async function setAppointmentStatusAction(input: { organizationId: string; appointmentId: string; status: AppointmentStatus }): Promise<SimpleActionResult> {
  return run(
    async (userId) => {
      const result = await agendaService.setStatus(userId, input)
      if ('error' in result) return { error: result.error, success: '' }
      revalidatePath(AGENDA_PATH, 'page')
      return { error: '', success: 'Cita actualizada' }
    },
    (error) => ({ error, success: '' }),
  )
}

export async function removeAppointmentAction(input: { organizationId: string; appointmentId: string }): Promise<SimpleActionResult> {
  return run(
    async (userId) => {
      const result = await agendaService.remove(userId, input)
      if ('error' in result) return { error: result.error, success: '' }
      revalidatePath(AGENDA_PATH, 'page')
      return { error: '', success: 'Cita eliminada' }
    },
    (error) => ({ error, success: '' }),
  )
}

const resourceFail = (error: string): ResourceActionResult => ({ error, success: '', resource: null })

export async function createResourceAction(input: { organizationId: string; name: string; color: string }): Promise<ResourceActionResult> {
  return run(async (userId) => {
    const result = await agendaService.createResource(userId, input)
    if ('error' in result) return resourceFail(result.error)
    revalidatePath(AGENDA_PATH, 'page')
    return { error: '', success: 'Profesional agregado', resource: result.resource }
  }, resourceFail)
}

export async function updateResourceAction(input: { organizationId: string; resourceId: string; name: string; color: string }): Promise<ResourceActionResult> {
  return run(async (userId) => {
    const result = await agendaService.updateResource(userId, input)
    if ('error' in result) return resourceFail(result.error)
    revalidatePath(AGENDA_PATH, 'page')
    return { error: '', success: 'Profesional actualizado', resource: result.resource }
  }, resourceFail)
}

export async function setResourceActiveAction(input: { organizationId: string; resourceId: string; active: boolean }): Promise<ResourceActionResult> {
  return run(async (userId) => {
    const result = await agendaService.setResourceActive(userId, input)
    if ('error' in result) return resourceFail(result.error)
    revalidatePath(AGENDA_PATH, 'page')
    return { error: '', success: result.resource.active ? 'Profesional reactivado' : 'Profesional archivado', resource: result.resource }
  }, resourceFail)
}
