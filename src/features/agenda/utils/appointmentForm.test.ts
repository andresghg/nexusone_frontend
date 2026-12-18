import { describe, expect, it } from 'vitest'
import type { AppointmentView } from '../types/agenda'
import { durationOptions, newAppointmentValues, nextHalfHour, valuesFromAppointment } from './appointmentForm'

describe('nextHalfHour', () => {
  it.each([
    ['10:00', '10:00'], ['10:01', '10:30'], ['10:07', '10:30'], ['10:30', '10:30'], ['10:31', '11:00'],
    ['00:00', '00:00'], ['23:00', '23:00'], ['23:01', '23:30'], ['23:31', '23:59'], ['23:59', '23:59'],
  ])('%s → %s', (time, expected) => {
    expect(nextHalfHour(time)).toBe(expected)
  })

  it('siempre devuelve una hora válida de la lista de 30 en 30 (o 23:59)', () => {
    for (let m = 0; m < 24 * 60; m += 7) {
      const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
      const result = nextHalfHour(time)
      expect(result).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/)
      expect(result >= time).toBe(true)
    }
  })
})

describe('durationOptions', () => {
  it('ofrece las habituales', () => {
    expect(durationOptions()).toEqual([15, 30, 45, 60, 90, 120])
  })

  it('suma la duración propia de una cita existente, en su lugar', () => {
    expect(durationOptions(50)).toEqual([15, 30, 45, 50, 60, 90, 120])
    expect(durationOptions(180)).toEqual([15, 30, 45, 60, 90, 120, 180])
  })

  it('no repite una que ya está ni acepta una fuera de rango', () => {
    expect(durationOptions(60)).toEqual([15, 30, 45, 60, 90, 120])
    expect(durationOptions(3)).toEqual([15, 30, 45, 60, 90, 120])
    expect(durationOptions(721)).toEqual([15, 30, 45, 60, 90, 120])
  })
})

describe('newAppointmentValues', () => {
  it('hoy: propone la próxima media hora', () => {
    expect(newAppointmentValues('2026-11-28', '2026-11-28', '10:07', null)).toMatchObject({ date: '2026-11-28', time: '10:30', durationMinutes: 30, title: '', customerId: null, contactName: '', contactPhone: '', notes: '' })
  })

  it('otro día: propone las 09:00', () => {
    expect(newAppointmentValues('2026-12-02', '2026-11-28', '15:45', null).time).toBe('09:00')
  })

  it('toma el profesional que se está filtrando', () => {
    expect(newAppointmentValues('2026-11-28', '2026-11-28', '10:00', 'ana').resourceId).toBe('ana')
  })
})

describe('valuesFromAppointment', () => {
  const appointment: AppointmentView = {
    id: 'a', title: 'Control', status: 'scheduled', notes: 'Trae exámenes', contactName: 'Ana', contactPhone: '+56 9 1234 5678', customerId: null, customerName: null,
    resourceId: 'r', resourceName: 'Luis', resourceColor: 'blue', startsAt: '2026-11-28T13:00:00.000Z', endsAt: '2026-11-28T13:45:00.000Z',
    date: '2026-11-28', startTime: '10:00', endTime: '10:45', durationMinutes: 45,
  }

  it('carga los valores de la cita tal como se ven en la zona de la empresa', () => {
    expect(valuesFromAppointment(appointment)).toEqual({
      title: 'Control', date: '2026-11-28', time: '10:00', durationMinutes: 45, customerId: null, contactName: 'Ana', contactPhone: '+56 9 1234 5678', resourceId: 'r', notes: 'Trae exámenes',
    })
  })
})
