import { describe, expect, it } from 'vitest'
import { agendaHref, parseAgendaParams, rangeFor, shiftDate } from './agendaParams'

const TODAY = '2026-11-28'
const ID = '33333333-3333-4333-8333-333333333333'

describe('parseAgendaParams', () => {
  it('sin parámetros: el día de hoy, todos los profesionales', () => {
    expect(parseAgendaParams({}, TODAY)).toEqual({ mode: 'dia', date: TODAY, resource: undefined })
  })

  it('lee vista, fecha y profesional', () => {
    expect(parseAgendaParams({ vista: 'semana', fecha: '2026-12-01', profesional: ID }, TODAY)).toEqual({ mode: 'semana', date: '2026-12-01', resource: ID })
  })

  it('"sin" significa solo las citas sin profesional', () => {
    expect(parseAgendaParams({ profesional: 'sin' }, TODAY).resource).toBe('none')
  })

  it.each([
    ['una vista desconocida', { vista: 'año' }, { mode: 'dia' }],
    ['una fecha que no existe', { fecha: '2026-02-30' }, { date: TODAY }],
    ['una fecha con otro formato', { fecha: '28-11-2026' }, { date: TODAY }],
    ['texto en vez de fecha', { fecha: 'mañana' }, { date: TODAY }],
    ['un profesional que no es UUID', { profesional: 'ana' }, { resource: undefined }],
    ['"todos" explícito', { profesional: 'todos' }, { resource: undefined }],
    ['un intento de inyección', { profesional: "'; drop table appointments;--" }, { resource: undefined }],
  ])('%s vuelve al valor por omisión', (_name, raw, expected) => {
    expect(parseAgendaParams(raw, TODAY)).toMatchObject(expected)
  })

  it('lee la vista del mes', () => {
    expect(parseAgendaParams({ vista: 'mes', fecha: '2026-12-15' }, TODAY)).toEqual({ mode: 'mes', date: '2026-12-15', resource: undefined })
  })

  it('si el parámetro viene repetido (?fecha=a&fecha=b) usa el primero', () => {
    expect(parseAgendaParams({ fecha: ['2026-12-01', '2026-12-02'], vista: ['semana', 'dia'] }, TODAY)).toMatchObject({ date: '2026-12-01', mode: 'semana' })
  })
})

describe('agendaHref', () => {
  const base = '/dashboard/acme/gestion/agenda'

  it('lo que es el valor por omisión no aparece en la dirección', () => {
    expect(agendaHref(base, { mode: 'dia', date: TODAY, resource: undefined }, TODAY)).toBe(base)
  })

  it('incluye solo lo que cambia', () => {
    expect(agendaHref(base, { mode: 'semana', date: TODAY, resource: undefined }, TODAY)).toBe(`${base}?vista=semana`)
    expect(agendaHref(base, { mode: 'dia', date: '2026-12-01', resource: undefined }, TODAY)).toBe(`${base}?fecha=2026-12-01`)
    expect(agendaHref(base, { mode: 'dia', date: TODAY, resource: 'none' }, TODAY)).toBe(`${base}?profesional=sin`)
    expect(agendaHref(base, { mode: 'semana', date: '2026-12-01', resource: ID }, TODAY)).toBe(`${base}?vista=semana&fecha=2026-12-01&profesional=${ID}`)
    expect(agendaHref(base, { mode: 'mes', date: TODAY, resource: undefined }, TODAY)).toBe(`${base}?vista=mes`)
    expect(agendaHref(base, { mode: 'mes', date: '2026-12-01', resource: ID }, TODAY)).toBe(`${base}?vista=mes&fecha=2026-12-01&profesional=${ID}`)
  })

  it('lo que se escribe se vuelve a leer igual (ida y vuelta)', () => {
    const cases = [
      { mode: 'dia' as const, date: TODAY, resource: undefined },
      { mode: 'semana' as const, date: '2027-01-04', resource: ID },
      { mode: 'dia' as const, date: '2026-12-31', resource: 'none' as const },
      { mode: 'mes' as const, date: '2027-02-01', resource: ID },
    ]
    for (const params of cases) {
      const query = Object.fromEntries(new URL(`http://x${agendaHref('/a', params, TODAY)}`).searchParams)
      expect(parseAgendaParams(query, TODAY)).toEqual(params)
    }
  })
})

describe('shiftDate', () => {
  it('un día en la vista del día, siete en la de la semana', () => {
    expect(shiftDate('2026-11-28', 'dia', 1)).toBe('2026-11-29')
    expect(shiftDate('2026-11-28', 'dia', -1)).toBe('2026-11-27')
    expect(shiftDate('2026-11-28', 'semana', 1)).toBe('2026-12-05')
    expect(shiftDate('2026-11-28', 'semana', -1)).toBe('2026-11-21')
  })

  it('cruza fin de mes y de año, y febrero bisiesto', () => {
    expect(shiftDate('2026-12-31', 'dia', 1)).toBe('2027-01-01')
    expect(shiftDate('2028-02-28', 'dia', 1)).toBe('2028-02-29')
    expect(shiftDate('2027-01-01', 'semana', -1)).toBe('2026-12-25')
  })

  it('en la vista del mes se pasa al día 1 del mes siguiente o anterior', () => {
    expect(shiftDate('2026-11-28', 'mes', 1)).toBe('2026-12-01')
    expect(shiftDate('2026-11-28', 'mes', -1)).toBe('2026-10-01')
    expect(shiftDate('2026-01-31', 'mes', 1)).toBe('2026-02-01') // sin 31 de febrero ni corrimientos al ir y volver
    expect(shiftDate('2026-03-31', 'mes', -1)).toBe('2026-02-01')
    expect(shiftDate('2026-12-15', 'mes', 1)).toBe('2027-01-01') // cruza de año
    expect(shiftDate('2027-01-15', 'mes', -1)).toBe('2026-12-01')
  })

  it('adelante y atrás se cancelan', () => {
    expect(shiftDate(shiftDate('2026-11-28', 'semana', 1), 'semana', -1)).toBe('2026-11-28')
  })
})

describe('rangeFor', () => {
  it('el mes va del lunes de la semana del día 1 al domingo de la semana del último día', () => {
    expect(rangeFor('mes', '2026-11-28')).toEqual({ from: '2026-10-26', to: '2026-12-06' }) // 1 nov es domingo, 30 nov es lunes
    expect(rangeFor('mes', '2026-11-01')).toEqual(rangeFor('mes', '2026-11-30')) // cualquier día del mes da la misma grilla
    expect(rangeFor('mes', '2027-02-10')).toEqual({ from: '2027-02-01', to: '2027-02-28' }) // febrero que calza en cuatro semanas
  })

  it('el día es solo ese día', () => {
    expect(rangeFor('dia', '2026-11-28')).toEqual({ from: '2026-11-28', to: '2026-11-28' })
  })

  it('la semana va de lunes a domingo y contiene la fecha', () => {
    expect(rangeFor('semana', '2026-11-28')).toEqual({ from: '2026-11-23', to: '2026-11-29' }) // sábado
    expect(rangeFor('semana', '2026-11-23')).toEqual({ from: '2026-11-23', to: '2026-11-29' }) // lunes
    expect(rangeFor('semana', '2026-11-29')).toEqual({ from: '2026-11-23', to: '2026-11-29' }) // domingo
  })
})
