import { describe, expect, it } from 'vitest'
import { addMonths, extendPaidUntil } from './paidUntil'

const d = (iso: string) => new Date(iso)

describe('addMonths', () => {
  it('suma meses de calendario conservando día y hora', () => {
    expect(addMonths(d('2026-11-15T13:45:10Z'), 1)).toEqual(d('2026-12-15T13:45:10Z'))
    expect(addMonths(d('2026-11-15T13:45:10Z'), 3)).toEqual(d('2027-02-15T13:45:10Z'))
  })

  it('cruza el año', () => {
    expect(addMonths(d('2026-12-20T00:00:00Z'), 1)).toEqual(d('2027-01-20T00:00:00Z'))
    expect(addMonths(d('2026-12-20T00:00:00Z'), 12)).toEqual(d('2027-12-20T00:00:00Z'))
    expect(addMonths(d('2026-06-01T00:00:00Z'), 25)).toEqual(d('2028-07-01T00:00:00Z'))
  })

  it('si el día no existe en el mes destino, queda en el último día de ese mes', () => {
    expect(addMonths(d('2026-01-31T10:00:00Z'), 1)).toEqual(d('2026-02-28T10:00:00Z'))
    expect(addMonths(d('2028-01-31T10:00:00Z'), 1)).toEqual(d('2028-02-29T10:00:00Z')) // bisiesto
    expect(addMonths(d('2026-03-31T10:00:00Z'), 1)).toEqual(d('2026-04-30T10:00:00Z'))
    expect(addMonths(d('2026-08-31T10:00:00Z'), 6)).toEqual(d('2027-02-28T10:00:00Z'))
  })

  it('un día 29 de febrero bisiesto más 12 meses cae en el 28 de febrero', () => {
    expect(addMonths(d('2028-02-29T00:00:00Z'), 12)).toEqual(d('2029-02-28T00:00:00Z'))
    expect(addMonths(d('2028-02-29T00:00:00Z'), 48)).toEqual(d('2032-02-29T00:00:00Z'))
  })

  it('no modifica la fecha original', () => {
    const original = d('2026-01-31T10:00:00Z')
    addMonths(original, 1)
    expect(original).toEqual(d('2026-01-31T10:00:00Z'))
  })
})

describe('extendPaidUntil', () => {
  const paidAt = d('2026-11-27T15:00:00Z')

  it('con tiempo pagado por delante, suma a continuación: no se pierde lo ya pagado', () => {
    expect(extendPaidUntil(d('2026-12-10T12:00:00Z'), paidAt, 1)).toEqual(d('2027-01-10T12:00:00Z'))
  })

  it('pagar dos veces seguidas acumula', () => {
    const first = extendPaidUntil(null, paidAt, 1)
    const second = extendPaidUntil(first, paidAt, 1)
    expect(second).toEqual(d('2027-01-27T15:00:00Z'))
  })

  it('si ya venció, cuenta desde el momento del pago (sin retroactivo)', () => {
    expect(extendPaidUntil(d('2026-10-01T00:00:00Z'), paidAt, 1)).toEqual(d('2026-12-27T15:00:00Z'))
  })

  it('sin vencimiento previo, cuenta desde el pago', () => {
    expect(extendPaidUntil(null, paidAt, 3)).toEqual(d('2027-02-27T15:00:00Z'))
  })

  it('si vence justo en el instante del pago, cuenta desde el pago', () => {
    expect(extendPaidUntil(paidAt, paidAt, 1)).toEqual(d('2026-12-27T15:00:00Z'))
  })

  it('no modifica las fechas recibidas', () => {
    const current = d('2026-12-10T12:00:00Z')
    extendPaidUntil(current, paidAt, 1)
    expect(current).toEqual(d('2026-12-10T12:00:00Z'))
    expect(paidAt).toEqual(d('2026-11-27T15:00:00Z'))
  })
})
