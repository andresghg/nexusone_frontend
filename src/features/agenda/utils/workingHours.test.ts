import { describe, expect, it } from 'vitest'
import { DEFAULT_HOURS, fromStored, hoursForDate, minutesToTime, timeToMinutes, toStored, weekdayOf } from './workingHours'

describe('timeToMinutes / minutesToTime', () => {
  it.each([['00:00', 0], ['09:30', 570], ['23:45', 1425], ['24:00', 1440]])('%s ↔ %i', (time, minutes) => {
    expect(timeToMinutes(time)).toBe(minutes)
    expect(minutesToTime(minutes)).toBe(time)
  })
  it.each(['9:30', '25:00', '24:15', '12:60', '', 'ab:cd', '12:5'])('rechaza "%s"', (time) => expect(timeToMinutes(time)).toBeNull())
})

describe('weekdayOf', () => {
  it('1 = lunes … 7 = domingo', () => {
    expect(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'].map(weekdayOf)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })
  it('no depende del año bisiesto ni del cambio de hora', () => {
    expect(weekdayOf('2028-02-29')).toBe(2) // martes
    expect(weekdayOf('2026-09-06')).toBe(7) // domingo del cambio de hora en Chile
  })
})

describe('fromStored / toStored', () => {
  it('sin filas devuelve los 7 días con el horario por defecto, sin compartir objetos con la constante', () => {
    const hours = fromStored([])
    expect(hours).toEqual(DEFAULT_HOURS)
    expect(hours).toHaveLength(7)
    hours[0].open = '10:00'
    expect(DEFAULT_HOURS[0].open).toBe('08:00')
  })

  it('traduce minutos a horas, marca los cerrados y completa los días que faltan con el valor por defecto', () => {
    const hours = fromStored([
      { weekday: 3, openMinute: 570, closeMinute: 1080 },
      { weekday: 7, openMinute: null, closeMinute: null },
    ])
    expect(hours[2]).toEqual({ weekday: 3, closed: false, open: '09:30', close: '18:00' })
    expect(hours[6]).toMatchObject({ weekday: 7, closed: true })
    expect(hours[0]).toEqual(DEFAULT_HOURS[0])
    expect(hours.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('ida y vuelta: lo que se guarda es lo que se lee', () => {
    const days = DEFAULT_HOURS.map((d) => (d.weekday === 6 ? { ...d, open: '10:00', close: '14:00' } : d.weekday === 7 ? { ...d, closed: true } : d))
    expect(fromStored(toStored(days))).toEqual(days)
  })

  it('un día cerrado se guarda con ambos minutos en null', () => {
    expect(toStored([{ weekday: 7, closed: true, open: '08:00', close: '20:00' }])).toEqual([{ weekday: 7, openMinute: null, closeMinute: null }])
  })
})

describe('hoursForDate', () => {
  it('devuelve el horario del día de la semana de esa fecha', () => {
    const hours = DEFAULT_HOURS.map((d) => (d.weekday === 6 ? { ...d, open: '10:00', close: '14:00' } : d))
    expect(hoursForDate(hours, '2026-12-05')).toMatchObject({ weekday: 6, open: '10:00', close: '14:00' })
    expect(hoursForDate(hours, '2026-12-04')).toMatchObject({ weekday: 5, open: '08:00' })
  })
})
