import { describe, expect, it } from 'vitest'
import { dayBoundsUtc, localToUtc, utcToLocal } from './zonedTime'

const iso = (d: Date) => d.toISOString()
const MIN = 60_000

describe('localToUtc · casos conocidos', () => {
  it.each([
    ['UTC', '2026-11-28', '10:00', '2026-11-28T10:00:00.000Z'],
    ['America/Santiago', '2026-11-28', '10:00', '2026-11-28T13:00:00.000Z'], // verano chileno: UTC−3
    ['America/Santiago', '2026-06-15', '10:00', '2026-06-15T14:00:00.000Z'], // invierno: UTC−4
    ['America/New_York', '2026-11-28', '10:00', '2026-11-28T15:00:00.000Z'], // UTC−5
    ['America/New_York', '2026-07-04', '10:00', '2026-07-04T14:00:00.000Z'], // UTC−4
    ['Asia/Kolkata', '2026-11-28', '10:00', '2026-11-28T04:30:00.000Z'], // UTC+5:30
    ['Asia/Tokyo', '2026-11-28', '10:00', '2026-11-28T01:00:00.000Z'],
    ['Pacific/Auckland', '2026-11-28', '10:00', '2026-11-27T21:00:00.000Z'], // UTC+13: cae el día anterior en UTC
  ])('%s %s %s → %s', (zone, date, time, expected) => {
    expect(iso(localToUtc(date, time, zone))).toBe(expected)
  })

  it('medianoche y 23:59 en una zona con desfase negativo caen al día siguiente en UTC', () => {
    expect(iso(localToUtc('2026-11-28', '23:59', 'America/Santiago'))).toBe('2026-11-29T02:59:00.000Z')
    expect(iso(localToUtc('2026-11-28', '00:00', 'America/Santiago'))).toBe('2026-11-28T03:00:00.000Z')
  })
})

describe('cambios de hora (Nueva York, reglas estables)', () => {
  it('una hora que NO existe (2:30 el 8 de marzo de 2026) se corre hacia adelante a las 3:30', () => {
    expect(iso(localToUtc('2026-03-08', '02:30', 'America/New_York'))).toBe('2026-03-08T07:30:00.000Z') // 03:30 EDT
    expect(utcToLocal(localToUtc('2026-03-08', '02:30', 'America/New_York'), 'America/New_York')).toEqual({ date: '2026-03-08', time: '03:30' })
  })

  it('una hora que se REPITE (1:30 el 1 de noviembre de 2026) vale la primera vez', () => {
    expect(iso(localToUtc('2026-11-01', '01:30', 'America/New_York'))).toBe('2026-11-01T05:30:00.000Z') // EDT, antes del cambio
  })

  it('justo antes y después del cambio, sin ambigüedad', () => {
    expect(iso(localToUtc('2026-03-08', '01:59', 'America/New_York'))).toBe('2026-03-08T06:59:00.000Z')
    expect(iso(localToUtc('2026-03-08', '03:00', 'America/New_York'))).toBe('2026-03-08T07:00:00.000Z')
    expect(iso(localToUtc('2026-11-01', '02:00', 'America/New_York'))).toBe('2026-11-01T07:00:00.000Z') // ya es EST
  })
})

describe('utcToLocal', () => {
  it('convierte a fecha y hora de pared de la zona', () => {
    expect(utcToLocal(new Date('2026-11-28T13:00:00Z'), 'America/Santiago')).toEqual({ date: '2026-11-28', time: '10:00' })
    expect(utcToLocal(new Date('2026-11-28T02:30:00Z'), 'America/Santiago')).toEqual({ date: '2026-11-27', time: '23:30' }) // día anterior
  })

  it('la medianoche es 00:00, nunca 24:00', () => {
    expect(utcToLocal(new Date('2026-11-28T03:00:00Z'), 'America/Santiago')).toEqual({ date: '2026-11-28', time: '00:00' })
    expect(utcToLocal(new Date('2026-11-28T00:00:00Z'), 'UTC')).toEqual({ date: '2026-11-28', time: '00:00' })
  })
})

// --- Propiedades: se buscan los días con cambio de hora en el propio sistema de zonas, sin fechas escritas a mano ---
const ZONES = ['America/Santiago', 'America/New_York', 'Europe/Madrid', 'Australia/Sydney', 'Australia/Lord_Howe', 'Asia/Kolkata', 'Pacific/Auckland', 'UTC']

/** Días de `year` (YYYY-MM-DD) en que el reloj de la zona cambia de hora, según el propio Intl. */
function transitionDays(zone: string, year: number): string[] {
  const offsetAt = (ms: number) => {
    const local = utcToLocal(new Date(ms), zone)
    const [y, m, d] = local.date.split('-').map(Number)
    const [h, mi] = local.time.split(':').map(Number)
    return Date.UTC(y, m - 1, d, h, mi) - Math.floor(ms / MIN) * MIN
  }
  const STEP = 6 * 60 * MIN
  const days: string[] = []
  for (let ms = Date.UTC(year, 0, 1); ms < Date.UTC(year + 1, 0, 1); ms += STEP) {
    if (offsetAt(ms) === offsetAt(ms + STEP)) continue
    // El cambio ocurre en algún punto de (ms, ms + STEP]: se acota al minuto
    let lo = ms
    let hi = ms + STEP
    while (hi - lo > MIN) {
      const mid = lo + Math.floor((hi - lo) / 2 / MIN) * MIN || lo + MIN
      if (offsetAt(mid) === offsetAt(lo)) lo = mid
      else hi = mid
    }
    // El "día del cambio" es el que muestra el reloj justo DESPUÉS de cambiar: el que dura 23 o 25 horas
    days.push(utcToLocal(new Date(hi + MIN), zone).date)
  }
  return [...new Set(days)]
}
const shiftDay = (date: string, delta: number) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10)
}
const wallOf = (date: string, time: string) => {
  const [y, m, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  return Date.UTC(y, m - 1, d, h, mi)
}

describe('las propiedades no son vacías', () => {
  it.each(['America/Santiago', 'America/New_York', 'Europe/Madrid', 'Australia/Sydney', 'Australia/Lord_Howe', 'Pacific/Auckland'])(
    '%s tiene dos cambios de hora en 2026, y se están probando',
    (zone) => {
      expect(transitionDays(zone, 2026)).toHaveLength(2)
    },
  )

  it.each(['Asia/Kolkata', 'UTC'])('%s no tiene cambios de hora', (zone) => {
    expect(transitionDays(zone, 2026)).toEqual([])
  })
})

describe.each(ZONES)('propiedades en %s', (zone) => {
  const sampleDays = [
    '2026-01-15', '2026-06-15', '2026-12-31', '2027-01-01',
    ...transitionDays(zone, 2026).flatMap((day) => [shiftDay(day, -1), day, shiftDay(day, 1)]),
  ]

  it('toda hora de pared existente vuelve a sí misma, y la primera vez que ocurre', () => {
    for (const day of sampleDays) {
      for (let minutes = 0; minutes < 24 * 60; minutes += 30) {
        const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
        const result = localToUtc(day, time, zone)
        const back = utcToLocal(result, zone)

        if (back.date === day && back.time === time) {
          // existe: ningún instante anterior (hasta 3 h) puede marcar la misma hora de pared
          for (let k = 1; k <= 12; k++) {
            const earlier = utcToLocal(new Date(result.getTime() - k * 15 * MIN), zone)
            expect(earlier.date === day && earlier.time === time, `${zone} ${day} ${time}: se repite antes`).toBe(false)
          }
        } else {
          // no existe: se corrió hacia adelante 30 o 60 minutos, y de verdad no hay ningún instante con esa hora de pared
          const shift = (wallOf(back.date, back.time) - wallOf(day, time)) / MIN
          expect([30, 60], `${zone} ${day} ${time} → ${back.date} ${back.time}`).toContain(shift)
          for (let k = -12; k <= 12; k++) {
            const around = utcToLocal(new Date(result.getTime() + k * 15 * MIN), zone)
            expect(around.date === day && around.time === time, `${zone} ${day} ${time}: sí existe`).toBe(false)
          }
        }
      }
    }
  })

  it('los días se enlazan sin huecos ni solapes: el fin de un día es el inicio del siguiente', () => {
    for (const day of sampleDays) {
      const today = dayBoundsUtc(day, zone)
      const tomorrow = dayBoundsUtc(shiftDay(day, 1), zone)
      expect(today.end.getTime(), `${zone} ${day}`).toBe(tomorrow.start.getTime())
      expect(today.start < today.end).toBe(true)
    }
  })

  it('un día dura 24 horas salvo el del cambio de hora (23/25, o 23,5/24,5 en Lord Howe)', () => {
    const transitions = new Set(transitionDays(zone, 2026))
    for (const day of sampleDays.filter((d) => d.startsWith('2026'))) {
      const hours = (dayBoundsUtc(day, zone).end.getTime() - dayBoundsUtc(day, zone).start.getTime()) / (60 * MIN)
      if (transitions.has(day)) expect(hours, `${zone} ${day}`).not.toBe(24)
      else expect(hours, `${zone} ${day}`).toBe(24)
    }
  })

  it('el inicio de cada día es su medianoche (o la primera hora que existe, si la medianoche se saltó)', () => {
    for (const day of sampleDays) {
      const local = utcToLocal(dayBoundsUtc(day, zone).start, zone)
      expect(local.date, `${zone} ${day}`).toBe(day)
      expect(['00:00', '00:30', '01:00']).toContain(local.time)
    }
  })
})

describe('dayBoundsUtc · ejemplos', () => {
  it('un día normal en Santiago empieza a las 03:00 UTC (verano) y dura 24 h', () => {
    const { start, end } = dayBoundsUtc('2026-11-28', 'America/Santiago')
    expect(iso(start)).toBe('2026-11-28T03:00:00.000Z')
    expect(iso(end)).toBe('2026-11-29T03:00:00.000Z')
  })

  it('en UTC es de medianoche a medianoche', () => {
    expect(dayBoundsUtc('2026-11-28', 'UTC')).toEqual({ start: new Date('2026-11-28T00:00:00Z'), end: new Date('2026-11-29T00:00:00Z') })
  })

  it('el día de la primavera en Nueva York dura 23 horas y el del otoño 25', () => {
    const hours = (d: string) => (dayBoundsUtc(d, 'America/New_York').end.getTime() - dayBoundsUtc(d, 'America/New_York').start.getTime()) / (60 * MIN)
    expect(hours('2026-03-08')).toBe(23)
    expect(hours('2026-11-01')).toBe(25)
  })
})
