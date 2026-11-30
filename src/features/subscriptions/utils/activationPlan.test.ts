import { describe, expect, it } from 'vitest'
import { planActivation, type ModuleRow } from './activationPlan'

const PAID_AT = new Date('2026-11-27T15:00:00Z')
const row = (id: string, paidUntil: Date | null, enabled = true): ModuleRow => ({ id, enabled, paidUntil })
const d = (iso: string) => new Date(iso)

describe('planActivation', () => {
  it('un módulo nunca contratado se crea, contando desde el pago', () => {
    expect(planActivation([], 1, PAID_AT)).toEqual({ kind: 'insert', paidUntil: d('2026-12-27T15:00:00Z') })
    expect(planActivation([], 12, PAID_AT)).toEqual({ kind: 'insert', paidUntil: d('2027-11-27T15:00:00Z') })
  })

  it('renovar con tiempo por delante suma a continuación', () => {
    expect(planActivation([row('a', d('2026-12-10T12:00:00Z'))], 1, PAID_AT)).toEqual({ kind: 'update', rowId: 'a', paidUntil: d('2027-01-10T12:00:00Z') })
  })

  it('renovar uno vencido cuenta desde el pago, sin retroactivo', () => {
    expect(planActivation([row('a', d('2026-10-01T00:00:00Z'))], 1, PAID_AT)).toEqual({ kind: 'update', rowId: 'a', paidUntil: d('2026-12-27T15:00:00Z') })
  })

  it('un módulo sin vencimiento no se toca: pagar no lo puede volver temporal', () => {
    expect(planActivation([row('a', null)], 3, PAID_AT)).toEqual({ kind: 'keep' })
  })

  it('si alguna fila activa no vence, no se toca aunque haya otras con fecha', () => {
    expect(planActivation([row('a', d('2026-12-10T00:00:00Z')), row('b', null)], 1, PAID_AT)).toEqual({ kind: 'keep' })
  })

  it('una fila apagada sin vencimiento no cuenta como "sin vencimiento": al pagar se reactiva con fecha', () => {
    expect(planActivation([row('a', null, false)], 1, PAID_AT)).toEqual({ kind: 'update', rowId: 'a', paidUntil: d('2026-12-27T15:00:00Z') })
  })

  it('un módulo apagado se reactiva y cuenta desde el pago, aunque tuviera fecha futura guardada', () => {
    expect(planActivation([row('a', d('2027-06-01T00:00:00Z'), false)], 1, PAID_AT)).toEqual({ kind: 'update', rowId: 'a', paidUntil: d('2026-12-27T15:00:00Z') })
  })

  it('con filas repetidas renueva la activa que más dura, en cualquier orden', () => {
    const rows = [row('vieja', d('2026-10-01T00:00:00Z')), row('buena', d('2026-12-20T00:00:00Z')), row('media', d('2026-12-01T00:00:00Z'))]
    const expected = { kind: 'update', rowId: 'buena', paidUntil: d('2027-01-20T00:00:00Z') }
    expect(planActivation(rows, 1, PAID_AT)).toEqual(expected)
    expect(planActivation([...rows].reverse(), 1, PAID_AT)).toEqual(expected)
  })

  it('ignora las filas apagadas cuando hay una activa', () => {
    expect(planActivation([row('off', d('2030-01-01T00:00:00Z'), false), row('on', d('2026-12-10T12:00:00Z'))], 1, PAID_AT)).toEqual({
      kind: 'update', rowId: 'on', paidUntil: d('2027-01-10T12:00:00Z'),
    })
  })

  it('el mes de cierre respeta el fin de mes', () => {
    expect(planActivation([], 1, d('2026-01-31T10:00:00Z'))).toEqual({ kind: 'insert', paidUntil: d('2026-02-28T10:00:00Z') })
  })
})
