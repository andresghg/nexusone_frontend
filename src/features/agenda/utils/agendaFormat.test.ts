import { describe, expect, it } from 'vitest'
import { formatDateHeading, formatDayShort, formatDuration, formatWeekRange } from './agendaFormat'

describe('formatDateHeading', () => {
  it('escribe el día completo en el idioma de la empresa', () => {
    const text = formatDateHeading('2026-11-28', 'es-CL')
    expect(text).toMatch(/sábado/i)
    expect(text).toContain('28')
    expect(text).toMatch(/noviembre/i)
    expect(text).toContain('2026')
  })

  it('respeta otro idioma', () => {
    expect(formatDateHeading('2026-11-28', 'en-US')).toMatch(/Saturday/)
  })

  it('no cambia de día según la zona del servidor (es una fecha de calendario)', () => {
    for (const day of ['2026-01-01', '2026-12-31', '2026-03-08', '2026-09-06']) {
      const number = String(Number(day.slice(8, 10)))
      expect(formatDateHeading(day, 'es-CL'), day).toContain(number)
    }
  })

  it('con un idioma que no existe devuelve la fecha tal cual en vez de fallar', () => {
    expect(formatDateHeading('2026-11-28', 'xx-invalid-locale-zzzzzzzzz')).toBe('2026-11-28')
  })
})

describe('formatDayShort', () => {
  it('día abreviado y número', () => {
    const text = formatDayShort('2026-11-28', 'es-CL')
    expect(text).toMatch(/sáb/i)
    expect(text).toContain('28')
  })
})

describe('formatWeekRange', () => {
  it('una semana dentro del mismo mes', () => {
    const text = formatWeekRange('2026-11-23', '2026-11-29', 'es-CL')
    expect(text).toContain('23')
    expect(text).toContain('29')
    expect(text).toMatch(/noviembre/i)
    expect(text).toContain('2026')
  })

  it('una semana que cruza de mes nombra los dos', () => {
    const text = formatWeekRange('2026-11-30', '2026-12-06', 'es-CL')
    expect(text).toMatch(/noviembre/i)
    expect(text).toMatch(/diciembre/i)
  })

  it('una semana que cruza de año nombra los dos años', () => {
    const text = formatWeekRange('2026-12-28', '2027-01-03', 'es-CL')
    expect(text).toContain('2026')
    expect(text).toContain('2027')
  })

  it('con un idioma inválido devuelve las fechas crudas', () => {
    expect(formatWeekRange('2026-11-23', '2026-11-29', 'xx-invalid-locale-zzzzzzzzz')).toBe('2026-11-23 – 2026-11-29')
  })
})

describe('formatDuration', () => {
  it.each([
    [5, '5 min'], [15, '15 min'], [45, '45 min'], [59, '59 min'],
    [60, '1 h'], [90, '1 h 30 min'], [120, '2 h'], [135, '2 h 15 min'], [720, '12 h'],
  ])('%s → %s', (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected)
  })
})
