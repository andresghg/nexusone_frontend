import { describe, expect, it } from 'vitest'
import { DEFAULT_REMINDER_RANGE, reminderDates } from './reminderWindow'

describe('reminderDates', () => {
  it('"Hoy" es solo el día de hoy', () => expect(reminderDates('hoy', '2026-12-09')).toEqual({ from: '2026-12-09', to: '2026-12-09' }))
  it('"Mañana" es solo el día siguiente', () => expect(reminderDates('manana', '2026-12-09')).toEqual({ from: '2026-12-10', to: '2026-12-10' }))
  it('"Próximos 2 días" son mañana y pasado mañana', () => expect(reminderDates('2dias', '2026-12-09')).toEqual({ from: '2026-12-10', to: '2026-12-11' }))
  it('"Próximos 7 días" empiezan mañana y no incluyen hoy', () => expect(reminderDates('7dias', '2026-12-09')).toEqual({ from: '2026-12-10', to: '2026-12-16' }))
  it('cruza el fin de mes y el de año', () => {
    expect(reminderDates('2dias', '2026-12-31')).toEqual({ from: '2027-01-01', to: '2027-01-02' })
    expect(reminderDates('manana', '2028-02-28')).toEqual({ from: '2028-02-29', to: '2028-02-29' }) // bisiesto
  })
  it('por defecto se recuerda "Mañana"', () => expect(DEFAULT_REMINDER_RANGE).toBe('manana'))
})
