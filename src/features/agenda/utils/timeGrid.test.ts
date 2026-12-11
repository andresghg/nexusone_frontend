import { describe, expect, it } from 'vitest'
import type { AgendaDayHours } from '../types/agenda'
import { appointmentSpan, blockBox, closedBands, dropTarget, gridRange, layoutColumn, minuteToPx, movedStartMinute, offsetToTime, PX_PER_MINUTE, snapDeltaY } from './timeGrid'
import { DEFAULT_HOURS } from './workingHours'

const week = (over: Record<number, Partial<AgendaDayHours>> = {}): AgendaDayHours[] => DEFAULT_HOURS.map((d) => ({ ...d, open: '09:00', close: '18:00', ...over[d.weekday] }))
const appt = (id: string, startTime: string, durationMinutes: number) => ({ id, startTime, durationMinutes })
const TUESDAY = '2026-12-01'
const SUNDAY = '2026-12-06'

describe('appointmentSpan', () => {
  it('empieza a su hora y dura lo que dura', () => expect(appointmentSpan(appt('a', '10:15', 45))).toEqual({ start: 615, end: 660 }))
  it('una cita que cruza la medianoche se corta en las 24:00 de su día', () => expect(appointmentSpan(appt('a', '23:30', 120))).toEqual({ start: 1410, end: 1440 }))
  it('una duración absurda no da una cita de alto cero', () => expect(appointmentSpan(appt('a', '10:00', 0)).end).toBe(601))
})

describe('gridRange', () => {
  it('es el horario del día, en horas completas', () => {
    expect(gridRange(week({ 2: { open: '09:30', close: '17:15' } }), [TUESDAY], [])).toEqual({ start: 540, end: 1080 })
  })

  it('en la semana abarca el día que abre más temprano y el que cierra más tarde', () => {
    const hours = week({ 2: { open: '07:00' }, 6: { close: '20:00' } })
    expect(gridRange(hours, ['2026-11-30', TUESDAY, '2026-12-05'], [])).toEqual({ start: 420, end: 1200 })
  })

  it('un día cerrado no cuenta: la semana usa solo los días abiertos que se ven', () => {
    const hours = week({ 1: { open: '06:00', closed: true } })
    expect(gridRange(hours, ['2026-11-30', TUESDAY], [])).toEqual({ start: 540, end: 1080 })
  })

  it('si todos los días que se ven están cerrados, usa el horario de la semana en vez de una grilla vacía', () => {
    expect(gridRange(week({ 7: { closed: true } }), [SUNDAY], [])).toEqual({ start: 540, end: 1080 })
  })

  it('se extiende hacia arriba y hacia abajo para que una cita fuera de horario se vea', () => {
    expect(gridRange(week(), [TUESDAY], [appt('a', '07:30', 30)])).toEqual({ start: 420, end: 1080 })
    expect(gridRange(week(), [TUESDAY], [appt('a', '19:30', 60)])).toEqual({ start: 540, end: 1260 }) // termina 20:30 → se ve hasta las 21:00
  })

  it('una cita dentro del horario no cambia el rango', () => {
    expect(gridRange(week(), [TUESDAY], [appt('a', '10:00', 60)])).toEqual({ start: 540, end: 1080 })
  })

  it('una cita en un día cerrado también se ve', () => {
    expect(gridRange(week({ 7: { closed: true } }), [SUNDAY], [appt('a', '23:00', 30)])).toEqual({ start: 540, end: 1440 })
  })

  it('nunca pasa de las 24:00 ni baja de una hora', () => {
    expect(gridRange(week({ 2: { open: '00:00', close: '24:00' } }), [TUESDAY], []).end).toBe(1440)
    expect(gridRange(week({ 2: { open: '09:00', close: '09:15' } }), [TUESDAY], [])).toEqual({ start: 540, end: 600 })
    expect(gridRange(week({ 2: { open: '23:45', close: '24:00' } }), [TUESDAY], [])).toEqual({ start: 1380, end: 1440 })
  })
})

describe('layoutColumn', () => {
  const pos = (items: ReturnType<typeof appt>[]) => layoutColumn(items).map((p) => [p.appointment.id, p.column, p.columns])

  it('citas separadas ocupan todo el ancho', () => {
    expect(pos([appt('a', '09:00', 30), appt('b', '10:00', 30)])).toEqual([['a', 0, 1], ['b', 0, 1]])
  })
  it('una cita que empieza justo cuando termina otra no se cruza con ella', () => {
    expect(pos([appt('a', '09:00', 30), appt('b', '09:30', 30)])).toEqual([['a', 0, 1], ['b', 0, 1]])
  })
  it('dos citas que se cruzan quedan lado a lado', () => {
    expect(pos([appt('a', '09:00', 60), appt('b', '09:30', 60)])).toEqual([['a', 0, 2], ['b', 1, 2]])
  })
  it('tres cruzadas a la vez usan tres columnas', () => {
    expect(pos([appt('a', '09:00', 90), appt('b', '09:15', 60), appt('c', '09:30', 30)])).toEqual([['a', 0, 3], ['b', 1, 3], ['c', 2, 3]])
  })
  it('una columna libre se reutiliza dentro del mismo grupo', () => {
    // a: 9:00–11:00, b: 9:30–10:00, c: 10:00–10:30 (entra en la columna de b), d: 12:00 aparte
    expect(pos([appt('a', '09:00', 120), appt('b', '09:30', 30), appt('c', '10:00', 30), appt('d', '12:00', 30)])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 1, 2], ['d', 0, 1]])
  })
  it('una cita que empieza justo cuando termina un grupo de cruces no hereda sus columnas', () => {
    // a y b se cruzan hasta las 10:00; c empieza a las 10:00 y debe tener todo el ancho
    const result = layoutColumn([appt('a', '09:00', 60), appt('b', '09:30', 30), appt('c', '10:00', 30)])
    expect(result.map((p) => [p.appointment.id, p.column, p.columns])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 1]])
  })
  it('cada grupo se reparte por separado: un cruce en la mañana no angosta las de la tarde', () => {
    const result = layoutColumn([appt('a', '09:00', 60), appt('b', '09:00', 60), appt('c', '15:00', 60)])
    expect(result.map((p) => p.columns)).toEqual([2, 2, 1])
  })
  it('el orden de entrada no importa y el resultado es estable ante empates', () => {
    const a = pos([appt('b', '09:00', 60), appt('a', '09:00', 60)])
    const b = pos([appt('a', '09:00', 60), appt('b', '09:00', 60)])
    expect(a).toEqual(b)
    expect(a).toEqual([['a', 0, 2], ['b', 1, 2]])
  })
  it('sin citas no hay nada que repartir', () => expect(layoutColumn([])).toEqual([]))
})

describe('closedBands', () => {
  const range = { start: 420, end: 1200 } // 07:00–20:00
  it('sombrea antes de abrir y después de cerrar', () => {
    expect(closedBands({ weekday: 2, closed: false, open: '09:00', close: '18:00' }, range)).toEqual([{ start: 420, end: 540 }, { start: 1080, end: 1200 }])
  })
  it('un día que abre y cierra en los bordes del rango no sombrea nada', () => {
    expect(closedBands({ weekday: 2, closed: false, open: '07:00', close: '20:00' }, range)).toEqual([])
  })
  it('un día cerrado se sombrea entero', () => {
    expect(closedBands({ weekday: 7, closed: true, open: '09:00', close: '18:00' }, range)).toEqual([{ start: 420, end: 1200 }])
  })
})

describe('minuteToPx / offsetToTime', () => {
  const range = { start: 540, end: 1080 }
  it('la primera hora del rango está arriba del todo', () => expect(minuteToPx(540, range)).toBe(0))
  it('una hora más abajo está a una hora de alto', () => expect(minuteToPx(600, range)).toBeCloseTo(60 * PX_PER_MINUTE))
  it('un clic arriba del todo es la hora de inicio de la grilla', () => expect(offsetToTime(0, range)).toBe('09:00'))
  it('un clic se ajusta al cuarto de hora hacia atrás', () => {
    expect(offsetToTime(60 * PX_PER_MINUTE + 1, range)).toBe('10:00')
    expect(offsetToTime(75 * PX_PER_MINUTE, range)).toBe('10:15')
    expect(offsetToTime(89 * PX_PER_MINUTE, range)).toBe('10:15')
  })
  it('un clic fuera de la grilla se ajusta a sus bordes', () => {
    expect(offsetToTime(-50, range)).toBe('09:00')
    expect(offsetToTime(99999, range)).toBe('17:45')
  })
})

describe('blockBox', () => {
  it('una sola cita ocupa todo el ancho, en cualquier modo', () => {
    expect(blockBox(0, 1, 'split')).toEqual({ left: 0, width: 100 })
    expect(blockBox(0, 1, 'cascade')).toEqual({ left: 0, width: 100 })
  })
  it('"split" reparte el ancho a partes iguales', () => {
    expect(blockBox(0, 2, 'split')).toEqual({ left: 0, width: 50 })
    expect(blockBox(2, 4, 'split')).toEqual({ left: 50, width: 25 })
  })
  it('"cascade" corre cada cita a la derecha y la de adelante tapa el final de la anterior', () => {
    expect(blockBox(0, 3, 'cascade')).toEqual({ left: 0, width: 100 })
    expect(blockBox(1, 3, 'cascade')).toEqual({ left: 16, width: 84 })
    expect(blockBox(2, 3, 'cascade')).toEqual({ left: 32, width: 68 })
  })
  it('"cascade" con muchas cruzadas deja a la última un ancho legible', () => {
    const last = blockBox(9, 10, 'cascade')
    expect(last.width).toBeGreaterThanOrEqual(45)
    expect(last.left + last.width).toBe(100)
  })
})

describe('movedStartMinute / snapDeltaY', () => {
  const range = { start: 540, end: 1080 } // 09:00–18:00
  it('sin movimiento, la cita se queda donde está (si ya estaba en un cuarto de hora)', () => expect(movedStartMinute(600, 0, 30, range)).toBe(600))
  it('el inicio se ajusta al cuarto de hora más cercano', () => {
    expect(movedStartMinute(600, 10 * PX_PER_MINUTE, 30, range)).toBe(615) // +10 min → 10:10 → 10:15
    expect(movedStartMinute(600, 6 * PX_PER_MINUTE, 30, range)).toBe(600) // +6 min → 10:06 → 10:00
    expect(movedStartMinute(600, -50 * PX_PER_MINUTE, 30, range)).toBe(555) // −50 min → 09:10 → 09:15
  })
  it('una cita en un minuto que no es cuarto de hora se acomoda al arrastrarla', () => expect(movedStartMinute(605, 0, 30, range)).toBe(600))
  it('no sale por arriba de la grilla', () => expect(movedStartMinute(600, -9999, 30, range)).toBe(540))
  it('no sale por abajo: queda en el último cuarto de hora de la grilla', () => expect(movedStartMinute(600, 9999, 15, range)).toBe(1065))
  it('una cita larga no puede terminar después de las 24:00', () => {
    const night = { start: 0, end: 1440 }
    expect(movedStartMinute(600, 99999, 120, night)).toBe(1320) // 22:00 + 2 h = 24:00
  })
  it('snapDeltaY es lo que se dibuja: el desplazamiento que deja el inicio en el cuarto de hora', () => {
    expect(snapDeltaY(600, 10 * PX_PER_MINUTE, 30, range)).toBeCloseTo(15 * PX_PER_MINUTE)
    expect(snapDeltaY(605, 0, 30, range)).toBeCloseTo(-5 * PX_PER_MINUTE)
  })
})

describe('dropTarget', () => {
  const range = { start: 540, end: 1080 }
  const base = { fromDate: '2026-12-01', startMinute: 600, durationMinutes: 45, deltaY: 0, overDate: '2026-12-01', range }
  it('soltada donde estaba no hace nada', () => expect(dropTarget(base)).toBeNull())
  it('soltada fuera de las columnas se cancela', () => expect(dropTarget({ ...base, deltaY: 100, overDate: null })).toBeNull())
  it('más abajo en el mismo día: nueva hora, mismo día, y la duración se conserva', () => {
    expect(dropTarget({ ...base, deltaY: 60 * PX_PER_MINUTE })).toEqual({ date: '2026-12-01', time: '11:00', endTime: '11:45' })
  })
  it('a otra columna a la misma hora: cambia el día y no la hora', () => {
    expect(dropTarget({ ...base, overDate: '2026-12-03' })).toEqual({ date: '2026-12-03', time: '10:00', endTime: '10:45' })
  })
  it('a otra columna y otra hora', () => {
    expect(dropTarget({ ...base, overDate: '2026-12-02', deltaY: -30 * PX_PER_MINUTE })).toEqual({ date: '2026-12-02', time: '09:30', endTime: '10:15' })
  })
  it('un movimiento tan chico que se ajusta a la misma hora cuenta como no moverla', () => {
    expect(dropTarget({ ...base, deltaY: 3 * PX_PER_MINUTE })).toBeNull()
  })
})
