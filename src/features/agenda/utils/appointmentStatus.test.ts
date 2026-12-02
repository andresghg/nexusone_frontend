import { describe, expect, it } from 'vitest'
import { APPOINTMENT_STATUSES, type AppointmentStatus } from '../types/agenda'
import { checkStatusChange } from './appointmentStatus'

const NOW = new Date('2026-11-28T15:00:00Z')
const PAST = new Date('2026-11-28T10:00:00Z')
const FUTURE = new Date('2026-11-29T10:00:00Z')
const check = (from: AppointmentStatus, to: AppointmentStatus, startsAt = PAST) => checkStatusChange(from, to, startsAt, NOW)

describe('checkStatusChange', () => {
  it.each(['completed', 'canceled', 'no_show'] as const)('una cita pendiente que ya empezó puede pasar a %s', (to) => {
    expect(check('scheduled', to)).toEqual({ ok: true })
  })

  it('cancelar una cita futura está permitido', () => {
    expect(check('scheduled', 'canceled', FUTURE)).toEqual({ ok: true })
  })

  it.each(['completed', 'no_show'] as const)('no se puede marcar %s una cita que aún no empieza', (to) => {
    expect(check('scheduled', to, FUTURE)).toEqual({ ok: false, error: 'La cita aún no empieza' })
  })

  it('una cita que empieza justo ahora ya se puede atender', () => {
    expect(checkStatusChange('scheduled', 'completed', NOW, NOW)).toEqual({ ok: true })
  })

  it.each(['completed', 'canceled', 'no_show'] as const)('una cita %s se puede reabrir a pendiente, también si es futura', (from) => {
    expect(check(from, 'scheduled')).toEqual({ ok: true })
    expect(check(from, 'scheduled', FUTURE)).toEqual({ ok: true })
  })

  it('entre estados cerrados no se salta: primero se reabre', () => {
    for (const from of ['completed', 'canceled', 'no_show'] as const) {
      for (const to of ['completed', 'canceled', 'no_show'] as const) {
        if (from !== to) expect(check(from, to), `${from} → ${to}`).toEqual({ ok: false, error: 'Reabre la cita antes de cambiarle el estado' })
      }
    }
  })

  it('cambiar al mismo estado se rechaza', () => {
    for (const status of APPOINTMENT_STATUSES) expect(check(status, status)).toEqual({ ok: false, error: 'La cita ya tiene ese estado' })
  })
})
