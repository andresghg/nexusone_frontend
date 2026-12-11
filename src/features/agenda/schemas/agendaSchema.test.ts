import { describe, expect, it } from 'vitest'
import {
  AppointmentIdSchema, CreateAppointmentSchema, CreateResourceSchema, ListAppointmentsSchema, SetAppointmentStatusSchema,
  ListRemindersSchema, SaveHoursSchema, SaveReminderTemplateSchema, SetResourceActiveSchema, UpdateAppointmentSchema, UpdateResourceSchema,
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

describe('SaveHoursSchema', () => {
  const day = (weekday: number, over: Partial<{ closed: boolean; open: string; close: string }> = {}) => ({ weekday, closed: false, open: '09:00', close: '18:00', ...over })
  const week = (over: Record<number, Partial<{ closed: boolean; open: string; close: string }>> = {}) => [1, 2, 3, 4, 5, 6, 7].map((n) => day(n, over[n]))
  const withDays = (days: unknown) => ({ organizationId: ORG, days })

  it('acepta una semana válida, con días cerrados y cierre a las 24:00', () => {
    expect(SaveHoursSchema.safeParse(withDays(week({ 6: { open: '10:00', close: '14:00' }, 7: { closed: true }, 1: { close: '24:00' } }))).success).toBe(true)
  })
  it('un día cerrado no valida sus horas', () => {
    expect(SaveHoursSchema.safeParse(withDays(week({ 7: { closed: true, open: 'xx', close: '' } }))).success).toBe(true)
  })
  it.each([
    ['cierre igual a la apertura', { 2: { open: '09:00', close: '09:00' } }, 'La hora de cierre debe ser posterior a la de apertura'],
    ['cierre antes de la apertura', { 2: { open: '18:00', close: '09:00' } }, 'La hora de cierre debe ser posterior a la de apertura'],
    ['hora mal escrita', { 2: { open: '9:00' } }, 'Hora inválida'],
    ['minutos que no son cuarto de hora', { 2: { open: '09:10' } }, 'Las horas van de 15 en 15 minutos'],
    ['abrir a las 24:00', { 2: { open: '24:00', close: '24:00' } }, 'Hora de apertura inválida'],
  ] as const)('rechaza %s', (_name, over, message) => expect(err(SaveHoursSchema, withDays(week(over)))).toBe(message))

  it('exige los 7 días, sin repetir ninguno', () => {
    expect(err(SaveHoursSchema, withDays(week().slice(0, 6)))).toBe('Faltan días en el horario')
    expect(err(SaveHoursSchema, withDays([...week().slice(0, 6), day(1)]))).toBe('Cada día de la semana debe aparecer una vez')
  })
  it('exige al menos un día abierto', () => {
    expect(err(SaveHoursSchema, withDays(week({ 1: { closed: true }, 2: { closed: true }, 3: { closed: true }, 4: { closed: true }, 5: { closed: true }, 6: { closed: true }, 7: { closed: true } })))).toBe('Deja al menos un día abierto')
  })
  it('rechaza un día de la semana fuera de 1 a 7 y una empresa inválida', () => {
    expect(err(SaveHoursSchema, withDays([...week().slice(0, 6), day(8)]))).toBe('Día inválido')
    expect(err(SaveHoursSchema, { organizationId: 'x', days: week() })).toBe('Empresa inválida')
  })
})

describe('contactPhone', () => {
  const base = { organizationId: ORG, title: 'Control', date: '2026-12-01', time: '10:00', durationMinutes: 30 }
  it('es opcional: sin él queda vacío', () => expect(CreateAppointmentSchema.parse(base).contactPhone).toBe(''))
  it('se recorta y se conserva tal como se escribió', () => expect(CreateAppointmentSchema.parse({ ...base, contactPhone: '  +56 9 1234 5678 ' }).contactPhone).toBe('+56 9 1234 5678'))
  it('admite hasta 30 caracteres y rechaza más', () => {
    expect(CreateAppointmentSchema.safeParse({ ...base, contactPhone: '9'.repeat(30) }).success).toBe(true)
    expect(err(CreateAppointmentSchema, { ...base, contactPhone: '9'.repeat(31) })).toBe('El teléfono admite hasta 30 caracteres')
  })
})

describe('ListRemindersSchema', () => {
  it.each(['hoy', 'manana', '2dias', '7dias'])('acepta "%s"', (range) => expect(ListRemindersSchema.safeParse({ organizationId: ORG, range }).success).toBe(true))
  it('rechaza cualquier otro rango y una empresa inválida', () => {
    expect(err(ListRemindersSchema, { organizationId: ORG, range: 'mes' })).toBe('Rango inválido')
    expect(err(ListRemindersSchema, { organizationId: ORG })).toBe('Rango inválido')
    expect(err(ListRemindersSchema, { organizationId: 'x', range: 'manana' })).toBe('Empresa inválida')
  })
})

describe('SaveReminderTemplateSchema', () => {
  const parse = (template: unknown) => SaveReminderTemplateSchema.safeParse({ organizationId: ORG, template })
  it('acepta una plantilla válida y null (volver al texto por defecto)', () => {
    expect(parse('Cita {fecha} a las {hora}').success).toBe(true)
    expect(parse(null).success).toBe(true)
  })
  it('rechaza una plantilla rota con el motivo', () => {
    expect(err(SaveReminderTemplateSchema, { organizationId: ORG, template: 'Hola {nombre}, {fecha} {hora}' })).toMatch(/La variable \{nombre\} no existe/)
    expect(err(SaveReminderTemplateSchema, { organizationId: ORG, template: 'Sin nada' })).toBe('El mensaje debe incluir {fecha} y {hora}')
    expect(err(SaveReminderTemplateSchema, { organizationId: ORG, template: '' })).toBe('Escribe el mensaje')
  })
  it('rechaza algo que no es texto ni null', () => {
    expect(parse(5).success).toBe(false)
    expect(parse(undefined).success).toBe(false)
  })
})
