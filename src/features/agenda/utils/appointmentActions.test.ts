import { describe, expect, it } from 'vitest'
import type { AppointmentStatus } from '../types/agenda'
import { availableStatusActions, canEditAppointment } from './appointmentActions'

const NOW = new Date('2026-11-28T15:00:00Z')
const PAST = '2026-11-28T10:00:00.000Z'
const FUTURE = '2026-11-29T10:00:00.000Z'
const statuses = (status: AppointmentStatus, startsAt: string) => availableStatusActions({ status, startsAt }, NOW).map((a) => a.status)

describe('availableStatusActions', () => {
  it('una cita pendiente que ya empezó se puede atender, marcar "no asistió" o cancelar', () => {
    expect(statuses('scheduled', PAST)).toEqual(['completed', 'no_show', 'canceled'])
  })

  it('una cita pendiente futura solo se puede cancelar: no se atiende el futuro', () => {
    expect(statuses('scheduled', FUTURE)).toEqual(['canceled'])
  })

  it.each(['completed', 'canceled', 'no_show'] as const)('una cita %s solo se puede reabrir', (status) => {
    expect(statuses(status, PAST)).toEqual(['scheduled'])
    expect(statuses(status, FUTURE)).toEqual(['scheduled'])
  })

  it('cancelar se marca como destructivo y los demás no', () => {
    const actions = availableStatusActions({ status: 'scheduled', startsAt: PAST }, NOW)
    expect(actions.find((a) => a.status === 'canceled')?.destructive).toBe(true)
    expect(actions.filter((a) => a.destructive)).toHaveLength(1)
  })

  it('lo que se ofrece coincide siempre con lo que el servidor acepta', () => {
    // La interfaz no puede ofrecer un cambio que luego se rechace
    for (const status of ['scheduled', 'completed', 'canceled', 'no_show'] as const) {
      for (const startsAt of [PAST, FUTURE]) {
        for (const action of availableStatusActions({ status, startsAt }, NOW)) {
          expect(action.status).not.toBe(status)
        }
      }
    }
  })
})

describe('canEditAppointment', () => {
  it('solo las pendientes', () => {
    expect(canEditAppointment({ status: 'scheduled' })).toBe(true)
    for (const status of ['completed', 'canceled', 'no_show'] as const) expect(canEditAppointment({ status })).toBe(false)
  })
})
