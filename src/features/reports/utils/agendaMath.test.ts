import { describe, expect, it } from 'vitest'
import { DEFAULT_DISPLAY_FORMAT } from '@/features/billing/types/billing'
import { attendanceRate, buildAgendaReport, durationText, NO_RESOURCE_NAME } from './agendaMath'

const range = { from: '2026-11-20', to: '2026-11-23' }
const build = (over: Partial<Parameters<typeof buildAgendaReport>[0]> = {}) =>
  buildAgendaReport({ range, granularity: 'day', display: DEFAULT_DISPLAY_FORMAT, buckets: [], resources: [], weekdays: [], hours: [], ...over })

describe('attendanceRate', () => {
  it('son las atendidas entre las ya cerradas, con un decimal', () => {
    expect(attendanceRate({ completed: 8, noShow: 2 })).toBe(80)
    expect(attendanceRate({ completed: 2, noShow: 1 })).toBe(66.7)
  })
  it('sin citas cerradas no hay porcentaje', () => {
    expect(attendanceRate({ completed: 0, noShow: 0 })).toBeNull()
  })
})

describe('buildAgendaReport · totales', () => {
  const buckets = [
    { bucket: '2026-11-20', status: 'completed', appointments: 4, minutes: 180 },
    { bucket: '2026-11-20', status: 'no_show', appointments: 1, minutes: 30 },
    { bucket: '2026-11-22', status: 'canceled', appointments: 2, minutes: 90 },
    { bucket: '2026-11-22', status: 'scheduled', appointments: 3, minutes: 120 },
    { bucket: '2026-11-23', status: 'completed', appointments: 1, minutes: 60 },
  ]

  it('cuenta cada estado y el total', () => {
    const { totals } = build({ buckets })
    expect(totals).toMatchObject({ total: 11, completed: 5, noShow: 1, canceled: 2, scheduled: 3 })
  })

  it('la asistencia sale de las citas cerradas y la cancelación de todas', () => {
    const { totals } = build({ buckets })
    expect(totals.attendanceRate).toBe(83.3) // 5 atendidas de 6 cerradas
    expect(totals.cancellationRate).toBe(18.2) // 2 de 11
  })

  it('el tiempo agendado no cuenta las canceladas, y el atendido solo las atendidas', () => {
    const { totals } = build({ buckets })
    expect(totals.bookedMinutes).toBe(180 + 30 + 120 + 60)
    expect(totals.completedMinutes).toBe(180 + 60)
  })

  it('sin citas todo queda en cero y sin porcentaje de asistencia', () => {
    expect(build().totals).toEqual({
      total: 0, scheduled: 0, completed: 0, canceled: 0, noShow: 0,
      attendanceRate: null, cancellationRate: 0, bookedMinutes: 0, completedMinutes: 0,
    })
  })

  it('un estado desconocido o un período fuera del rango no se cuenta', () => {
    const { totals } = build({
      buckets: [
        { bucket: '2026-11-20', status: 'rara', appointments: 9, minutes: 60 },
        { bucket: '2026-10-01', status: 'completed', appointments: 9, minutes: 60 },
      ],
    })
    expect(totals.total).toBe(0)
  })
})

describe('buildAgendaReport · por período', () => {
  it('trae todos los días del rango, también los sin citas', () => {
    const { points } = build({ buckets: [{ bucket: '2026-11-21', status: 'completed', appointments: 2, minutes: 60 }] })
    expect(points.map((p) => [p.bucket, p.total])).toEqual([['2026-11-20', 0], ['2026-11-21', 2], ['2026-11-22', 0], ['2026-11-23', 0]])
    expect(points[1]).toMatchObject({ completed: 2, scheduled: 0, canceled: 0, noShow: 0 })
  })

  it('en rangos largos agrupa por mes', () => {
    const { points } = build({
      range: { from: '2026-09-15', to: '2026-11-10' },
      granularity: 'month',
      buckets: [{ bucket: '2026-10', status: 'completed', appointments: 5, minutes: 300 }],
    })
    expect(points.map((p) => [p.bucket, p.total])).toEqual([['2026-09', 0], ['2026-10', 5], ['2026-11', 0]])
  })
})

describe('buildAgendaReport · por profesional', () => {
  const resources = [
    { resourceId: 'r1', name: 'Ana', status: 'completed', appointments: 6, minutes: 360 },
    { resourceId: 'r1', name: 'Ana', status: 'no_show', appointments: 2, minutes: 60 },
    { resourceId: 'r1', name: 'Ana', status: 'canceled', appointments: 1, minutes: 30 },
    { resourceId: 'r2', name: 'Beto', status: 'completed', appointments: 1, minutes: 45 },
    { resourceId: null, name: null, status: 'scheduled', appointments: 3, minutes: 90 },
  ]

  it('agrupa por profesional con sus conteos, tiempo agendado y asistencia', () => {
    const [ana] = build({ resources }).resources
    expect(ana).toMatchObject({ resourceId: 'r1', name: 'Ana', total: 9, completed: 6, noShow: 2, canceled: 1, bookedMinutes: 420, attendanceRate: 75 })
  })

  it('ordena por cantidad de citas y las sin profesional van juntas con su nombre', () => {
    const rows = build({ resources }).resources
    expect(rows.map((r) => [r.name, r.total])).toEqual([['Ana', 9], [NO_RESOURCE_NAME, 3], ['Beto', 1]])
    expect(rows[1].resourceId).toBeNull()
  })

  it('con las mismas citas ordena por nombre, siempre igual', () => {
    const rows = build({
      resources: [
        { resourceId: 'b', name: 'Zoe', status: 'completed', appointments: 1, minutes: 30 },
        { resourceId: 'a', name: 'Álvaro', status: 'completed', appointments: 1, minutes: 30 },
      ],
    }).resources
    expect(rows.map((r) => r.name)).toEqual(['Álvaro', 'Zoe'])
  })

  it('quien solo tiene citas pendientes no tiene porcentaje de asistencia', () => {
    expect(build({ resources: [{ resourceId: 'r1', name: 'Ana', status: 'scheduled', appointments: 2, minutes: 60 }] }).resources[0].attendanceRate).toBeNull()
  })
})

describe('buildAgendaReport · días y horas', () => {
  it('siempre trae los siete días de la semana, de lunes a domingo', () => {
    const { weekdays } = build({ weekdays: [{ weekday: 6, appointments: 4 }, { weekday: 1, appointments: 2 }] })
    expect(weekdays.map((d) => [d.weekday, d.appointments])).toEqual([[1, 2], [2, 0], [3, 0], [4, 0], [5, 0], [6, 4], [7, 0]])
  })

  it('solo trae las horas con citas, de menor a mayor', () => {
    const { hours } = build({ hours: [{ hour: 15, appointments: 3 }, { hour: 9, appointments: 5 }, { hour: 11, appointments: 0 }, { hour: 30, appointments: 2 }] })
    expect(hours).toEqual([{ hour: 9, appointments: 5 }, { hour: 15, appointments: 3 }])
  })
})

describe('durationText', () => {
  it('dice el tiempo en horas y minutos', () => {
    expect(durationText(0)).toBe('0 min')
    expect(durationText(45)).toBe('45 min')
    expect(durationText(120)).toBe('2 h')
    expect(durationText(90)).toBe('1 h 30 min')
    expect(durationText(-5)).toBe('0 min')
  })
})
