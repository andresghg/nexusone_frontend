import { describe, expect, it } from 'vitest'
import {
  AppointmentIdSchema, CreateAppointmentSchema, CreateResourceSchema, ListAppointmentsSchema, SetAppointmentStatusSchema,
  SetResourceActiveSchema, UpdateAppointmentSchema, UpdateResourceSchema,
} from './agendaSchema'

const ORG = '11111111-1111-4111-8111-111111111111'
const ID = '33333333-3333-4333-8333-333333333333'
const base = { organizationId: ORG, title: 'Control', date: '2026-11-28', time: '10:30', durationMinutes: 30 }
const err = (schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string }[] } } }, input: unknown) => {
  const r = schema.safeParse(input)
  return r.success ? null : r.error!.issues[0].message
}

describe('CreateAppointmentSchema', () => {
  it('acepta lo mínimo y rellena los valores por omisión', () => {
    const parsed = CreateAppointmentSchema.parse(base)
    expect(parsed).toMatchObject({ title: 'Control', customerId: null, resourceId: null, contactName: '', notes: '', allowOverlap: false })
  })

  it('recorta espacios del título, el nombre y las notas', () => {
    const parsed = CreateAppointmentSchema.parse({ ...base, title: '  Control  ', contactName: ' Ana ', notes: '  hola ' })
    expect([parsed.title, parsed.contactName, parsed.notes]).toEqual(['Control', 'Ana', 'hola'])
  })

  it.each([
    ['sin título', { title: '' }, 'Escribe un título'],
    ['título de solo espacios', { title: '   ' }, 'Escribe un título'],
    ['título demasiado largo', { title: 'x'.repeat(121) }, 'El título admite hasta 120 caracteres'],
    ['una fecha que no existe', { date: '2026-02-30' }, 'Fecha inválida'],
    ['una fecha con otro formato', { date: '28-11-2026' }, 'Fecha inválida'],
    ['hora 24:00', { time: '24:00' }, 'Hora inválida'],
    ['minutos 60', { time: '10:60' }, 'Hora inválida'],
    ['hora sin cero', { time: '9:30' }, 'Hora inválida'],
    ['duración menor a 5 minutos', { durationMinutes: 4 }, 'La duración mínima es de 5 minutos'],
    ['duración mayor a 12 horas', { durationMinutes: 725 }, 'La duración máxima es de 12 horas'],
    ['duración que no va de 5 en 5', { durationMinutes: 32 }, 'La duración va de 5 en 5 minutos'],
    ['duración fraccionaria', { durationMinutes: 30.5 }, 'Duración inválida'],
    ['duración como texto', { durationMinutes: '30' }, 'Duración inválida'],
    ['empresa que no es UUID', { organizationId: 'abc' }, 'Empresa inválida'],
    ['cliente que no es UUID', { customerId: 'abc' }, 'Identificador inválido'],
    ['notas demasiado largas', { notes: 'x'.repeat(2001) }, 'Las notas admiten hasta 2000 caracteres'],
    ['nombre de contacto demasiado largo', { contactName: 'x'.repeat(121) }, 'El nombre admite hasta 120 caracteres'],
  ])('rechaza %s', (_name, override, message) => {
    expect(err(CreateAppointmentSchema, { ...base, ...override })).toBe(message)
  })

  it.each([5, 30, 45, 60, 720])('acepta %s minutos', (durationMinutes) => {
    expect(CreateAppointmentSchema.safeParse({ ...base, durationMinutes }).success).toBe(true)
  })

  it.each(['00:00', '09:05', '23:59'])('acepta la hora %s', (time) => {
    expect(CreateAppointmentSchema.safeParse({ ...base, time }).success).toBe(true)
  })

  it('un cliente o profesional vacío o nulo significa "ninguno"', () => {
    for (const empty of ['', null, undefined]) {
      const parsed = CreateAppointmentSchema.parse({ ...base, customerId: empty, resourceId: empty })
      expect([parsed.customerId, parsed.resourceId]).toEqual([null, null])
    }
    expect(CreateAppointmentSchema.parse({ ...base, customerId: ID, resourceId: ID })).toMatchObject({ customerId: ID, resourceId: ID })
  })

  it('descarta campos desconocidos (nada de ids ni estados inyectados)', () => {
    const parsed = CreateAppointmentSchema.parse({ ...base, status: 'completed', createdBy: 'x', id: ID })
    expect(Object.keys(parsed)).not.toContain('status')
    expect(Object.keys(parsed)).not.toContain('createdBy')
    expect(Object.keys(parsed)).not.toContain('id')
  })
})

describe('UpdateAppointmentSchema', () => {
  it('exige la cita', () => {
    expect(UpdateAppointmentSchema.safeParse({ ...base, appointmentId: ID }).success).toBe(true)
    expect(err(UpdateAppointmentSchema, base)).toBe('Cita inválida')
    expect(err(UpdateAppointmentSchema, { ...base, appointmentId: 'x' })).toBe('Cita inválida')
  })
})

describe('SetAppointmentStatusSchema', () => {
  it.each(['scheduled', 'completed', 'canceled', 'no_show'])('acepta %s', (status) => {
    expect(SetAppointmentStatusSchema.safeParse({ organizationId: ORG, appointmentId: ID, status }).success).toBe(true)
  })
  it('rechaza un estado inventado', () => {
    expect(err(SetAppointmentStatusSchema, { organizationId: ORG, appointmentId: ID, status: 'paid' })).toBe('Estado inválido')
  })
})

describe('AppointmentIdSchema', () => {
  it('exige empresa y cita', () => {
    expect(AppointmentIdSchema.safeParse({ organizationId: ORG, appointmentId: ID }).success).toBe(true)
    expect(AppointmentIdSchema.safeParse({ organizationId: ORG }).success).toBe(false)
  })
})

describe('ListAppointmentsSchema', () => {
  it('acepta un rango y un filtro opcional por profesional o "none"', () => {
    expect(ListAppointmentsSchema.safeParse({ organizationId: ORG, from: '2026-11-23', to: '2026-11-29' }).success).toBe(true)
    expect(ListAppointmentsSchema.safeParse({ organizationId: ORG, from: '2026-11-23', to: '2026-11-29', resourceId: ID }).success).toBe(true)
    expect(ListAppointmentsSchema.safeParse({ organizationId: ORG, from: '2026-11-23', to: '2026-11-29', resourceId: 'none' }).success).toBe(true)
  })
  it('rechaza fechas inválidas y filtros que no son ni UUID ni "none"', () => {
    expect(err(ListAppointmentsSchema, { organizationId: ORG, from: '2026-13-01', to: '2026-11-29' })).toBe('Fecha inválida')
    expect(ListAppointmentsSchema.safeParse({ organizationId: ORG, from: '2026-11-23', to: '2026-11-29', resourceId: 'todos' }).success).toBe(false)
  })
})

describe('esquemas de profesionales', () => {
  it('crear: nombre y color obligatorios', () => {
    expect(CreateResourceSchema.parse({ organizationId: ORG, name: '  Ana  ', color: 'teal' })).toMatchObject({ name: 'Ana', color: 'teal' })
    expect(err(CreateResourceSchema, { organizationId: ORG, name: '', color: 'teal' })).toBe('Escribe un nombre')
    expect(err(CreateResourceSchema, { organizationId: ORG, name: 'x'.repeat(61), color: 'teal' })).toBe('El nombre admite hasta 60 caracteres')
    expect(err(CreateResourceSchema, { organizationId: ORG, name: 'Ana', color: 'fucsia' })).toBe('Color inválido')
  })
  it('actualizar y archivar exigen el profesional', () => {
    expect(UpdateResourceSchema.safeParse({ organizationId: ORG, resourceId: ID, name: 'Ana', color: 'blue' }).success).toBe(true)
    expect(err(UpdateResourceSchema, { organizationId: ORG, name: 'Ana', color: 'blue' })).toBe('Profesional inválido')
    expect(SetResourceActiveSchema.safeParse({ organizationId: ORG, resourceId: ID, active: false }).success).toBe(true)
    expect(SetResourceActiveSchema.safeParse({ organizationId: ORG, resourceId: ID, active: 'no' }).success).toBe(false)
  })
})
