import { describe, expect, it } from 'vitest'
import { MAX_RANGE_DAYS } from '../constants'
import { addMonths, daysBetween, firstOfMonth, monthGridDates, rangeBoundsUtc, weekDates } from './agendaRange'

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

describe('firstOfMonth y addMonths', () => {
  it('firstOfMonth da el día 1 del mismo mes', () => {
    expect(firstOfMonth('2026-11-28')).toBe('2026-11-01')
    expect(firstOfMonth('2026-12-01')).toBe('2026-12-01')
  })

  it('addMonths da siempre el día 1, cruzando años', () => {
    expect(addMonths('2026-11-28', 1)).toBe('2026-12-01')
    expect(addMonths('2026-12-31', 1)).toBe('2027-01-01')
    expect(addMonths('2027-01-31', -1)).toBe('2026-12-01')
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-01') // el 31 no existe en febrero: no importa, es el día 1
    expect(addMonths('2026-11-15', 0)).toBe('2026-11-01')
    expect(addMonths('2026-11-15', 14)).toBe('2028-01-01')
    expect(addMonths('2026-11-15', -11)).toBe('2025-12-01')
  })
})

describe('monthGridDates', () => {
  it('noviembre de 2026 (empieza domingo y termina lunes) ocupa seis semanas', () => {
    const grid = monthGridDates('2026-11-15')
    expect(grid).toHaveLength(42)
    expect(grid[0]).toBe('2026-10-26')
    expect(grid[41]).toBe('2026-12-06')
  })

  it('un febrero que empieza lunes y no es bisiesto ocupa exactamente cuatro semanas', () => {
    const grid = monthGridDates('2027-02-20')
    expect(grid).toHaveLength(28)
    expect(grid[0]).toBe('2027-02-01')
    expect(grid[27]).toBe('2027-02-28')
  })

  it('febrero bisiesto incluye el 29', () => {
    expect(monthGridDates('2028-02-10')).toContain('2028-02-29')
  })

  it('es la misma grilla para cualquier día del mes', () => {
    const expected = monthGridDates('2026-11-01')
    for (const day of ['2026-11-02', '2026-11-15', '2026-11-30']) expect(monthGridDates(day)).toEqual(expected)
  })

  it('en cualquier mes de seis años: semanas completas lunes–domingo, consecutivas, con todo el mes y dentro del límite de la lista', () => {
    for (let i = 0; i < 72; i++) {
      const first = addMonths('2025-01-01', i)
      const lastDay = addMonths(first, 1)
      const grid = monthGridDates(first)
      expect(grid.length % 7, first).toBe(0)
      expect(grid.length, first).toBeGreaterThanOrEqual(28)
      expect(grid.length, first).toBeLessThanOrEqual(MAX_RANGE_DAYS)
      expect(new Date(`${grid[0]}T00:00:00Z`).getUTCDay(), first).toBe(1) // empieza en lunes
      expect(new Date(`${grid[grid.length - 1]}T00:00:00Z`).getUTCDay(), first).toBe(0) // termina en domingo
      grid.slice(1).forEach((d, k) => expect(daysBetween(grid[k], d)).toBe(1))
      expect(grid).toContain(first)
      expect(grid).toContain(new Date(Date.UTC(Number(lastDay.slice(0, 4)), Number(lastDay.slice(5, 7)) - 1, 0)).toISOString().slice(0, 10)) // último día del mes
      expect(rangeBoundsUtc(grid[0], grid[grid.length - 1], 'America/Santiago').ok, first).toBe(true) // el servicio la acepta
    }
  })
})
