import { describe, expect, it } from 'vitest'
import { daysBetween, rangeBoundsUtc, weekDates } from './agendaRange'

describe('weekDates', () => {
  it('devuelve de lunes a domingo la semana que contiene la fecha', () => {
    expect(weekDates('2026-11-28')).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']) // sábado
  })

  it('el lunes abre la semana y el domingo la cierra', () => {
    expect(weekDates('2026-11-23')[0]).toBe('2026-11-23')
    expect(weekDates('2026-11-29')[0]).toBe('2026-11-23') // domingo: sigue en la semana que empezó el lunes anterior
    expect(weekDates('2026-11-29')[6]).toBe('2026-11-29')
    expect(weekDates('2026-11-30')[0]).toBe('2026-11-30') // el lunes siguiente abre otra
  })

  it('cruza el fin de mes y de año, y febrero bisiesto', () => {
    expect(weekDates('2026-12-31')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
    expect(weekDates('2028-02-29')).toEqual(['2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03', '2028-03-04', '2028-03-05'])
  })

  it('siempre son siete días consecutivos, cualquiera sea la fecha del año', () => {
    for (let i = 0; i < 400; i++) {
      const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
      const week = weekDates(date)
      expect(week).toHaveLength(7)
      expect(week).toContain(date)
      week.slice(1).forEach((d, k) => expect(daysBetween(week[k], d)).toBe(1))
      expect(new Date(`${week[0]}T00:00:00Z`).getUTCDay()).toBe(1) // lunes
    }
  })
})

describe('daysBetween', () => {
  it('cuenta días de calendario', () => {
    expect(daysBetween('2026-11-28', '2026-11-28')).toBe(0)
    expect(daysBetween('2026-11-28', '2026-12-01')).toBe(3)
    expect(daysBetween('2026-12-01', '2026-11-28')).toBe(-3)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2)
  })
})

describe('rangeBoundsUtc', () => {
  it('un día: de su inicio al inicio del siguiente, en la zona de la empresa', () => {
    const r = rangeBoundsUtc('2026-11-28', '2026-11-28', 'America/Santiago')
    expect(r).toEqual({ ok: true, startsAt: new Date('2026-11-28T03:00:00Z'), endsAt: new Date('2026-11-29T03:00:00Z') })
  })

  it('una semana completa', () => {
    const r = rangeBoundsUtc('2026-11-23', '2026-11-29', 'UTC')
    expect(r).toEqual({ ok: true, startsAt: new Date('2026-11-23T00:00:00Z'), endsAt: new Date('2026-11-30T00:00:00Z') })
  })

  it.each([
    ['una fecha que no existe', '2026-02-30', '2026-03-01', 'Fecha inválida'],
    ['texto que no es fecha', 'hoy', '2026-03-01', 'Fecha inválida'],
    ['un final anterior al inicio', '2026-11-28', '2026-11-27', 'La fecha final no puede ser anterior a la inicial'],
    ['más de 42 días', '2026-01-01', '2026-02-12', 'El rango no puede pasar de 42 días'],
  ])('rechaza %s', (_name, from, to, error) => {
    expect(rangeBoundsUtc(from, to, 'UTC')).toEqual({ ok: false, error })
  })

  it('acepta exactamente 42 días (6 semanas)', () => {
    expect(rangeBoundsUtc('2026-01-01', '2026-02-11', 'UTC').ok).toBe(true)
  })
})
