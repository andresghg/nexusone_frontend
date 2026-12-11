import type { AppointmentView, Resource } from '../types/agenda'

export const ORG = '11111111-1111-4111-8111-111111111111'
export const ANA_ID = '33333333-3333-4333-8333-333333333333'
export const LUIS_ID = '44444444-4444-4444-8444-444444444444'
export const NOW_ISO = '2026-11-28T15:10:00.000Z' // 12:10 en Santiago

export const appointment = (over: Partial<AppointmentView> = {}): AppointmentView => ({
  id: 'a-1', title: 'Control de rutina', status: 'scheduled', notes: '', contactName: '', contactPhone: '', customerId: null, customerName: null,
  resourceId: null, resourceName: null, resourceColor: null,
  startsAt: '2026-11-28T13:00:00.000Z', endsAt: '2026-11-28T13:45:00.000Z', // 10:00–10:45: ya empezó
  date: '2026-11-28', startTime: '10:00', endTime: '10:45', durationMinutes: 45, ...over,
})

export const future = (over: Partial<AppointmentView> = {}) =>
  appointment({ id: 'a-f', date: '2026-11-30', startsAt: '2026-11-30T13:00:00.000Z', endsAt: '2026-11-30T13:45:00.000Z', ...over })

export const ana: Resource = { id: ANA_ID, name: 'Ana', color: 'teal', active: true }
export const luis: Resource = { id: LUIS_ID, name: 'Luis', color: 'blue', active: true }
export const archived: Resource = { id: '55555555-5555-4555-8555-555555555555', name: 'Pedro', color: 'red', active: false }
