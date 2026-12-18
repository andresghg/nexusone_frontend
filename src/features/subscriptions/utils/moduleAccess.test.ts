import { describe, expect, it } from 'vitest'
import { GRACE_DAYS } from '../constants'
import { moduleAccess } from './moduleAccess'

const DAY = 24 * 60 * 60 * 1000
const PAID_UNTIL = new Date('2026-12-10T12:00:00Z')
const at = (offsetMs: number) => new Date(PAID_UNTIL.getTime() + offsetMs)
const access = (now: Date, over: { enabled?: boolean; paidUntil?: Date | null } = {}) =>
  moduleAccess({ enabled: over.enabled ?? true, paidUntil: over.paidUntil === undefined ? PAID_UNTIL : over.paidUntil }, now)

describe('moduleAccess', () => {
  it('sin vencimiento (empresas anteriores al cobro) siempre está activo', () => {
    expect(access(new Date('2099-01-01'), { paidUntil: null })).toEqual({ state: 'active', paidUntil: null, graceEndsAt: null, daysLeft: null })
  })

  it('apagado (enabled = false) no se ve, tenga o no fecha pagada', () => {
    expect(access(at(-DAY), { enabled: false }).state).toBe('off')
    expect(access(at(-DAY), { enabled: false, paidUntil: null }).state).toBe('off')
  })

  it('antes del vencimiento está activo y dice cuántos días quedan (redondeo hacia arriba)', () => {
    expect(access(at(-30 * DAY))).toMatchObject({ state: 'active', daysLeft: 30 })
    expect(access(at(-DAY))).toMatchObject({ state: 'active', daysLeft: 1 })
    expect(access(at(-DAY / 2))).toMatchObject({ state: 'active', daysLeft: 1 }) // 12 horas: "1 día"
    expect(access(at(-1))).toMatchObject({ state: 'active', daysLeft: 1 }) // un milisegundo antes
  })

  it('en el instante exacto del vencimiento empieza la gracia (el vencimiento es exclusivo)', () => {
    expect(access(at(0)).state).toBe('grace')
  })

  it('durante la gracia funciona completo y cuenta los días que quedan', () => {
    expect(access(at(0))).toMatchObject({ state: 'grace', daysLeft: GRACE_DAYS })
    expect(access(at(2 * DAY))).toMatchObject({ state: 'grace', daysLeft: GRACE_DAYS - 2 })
    expect(access(at(GRACE_DAYS * DAY - 1))).toMatchObject({ state: 'grace', daysLeft: 1 })
  })

  it('en el instante exacto del fin de la gracia pasa a solo lectura', () => {
    expect(access(at(GRACE_DAYS * DAY)).state).toBe('read_only')
  })

  it('en solo lectura ya no hay días que contar y se conoce cuándo terminó la gracia', () => {
    const result = access(at(30 * DAY))
    expect(result).toMatchObject({ state: 'read_only', daysLeft: null })
    expect(result.graceEndsAt).toEqual(at(GRACE_DAYS * DAY))
  })

  it('la gracia es configurable', () => {
    const paid = { enabled: true, paidUntil: PAID_UNTIL }
    expect(moduleAccess(paid, at(2 * DAY), 1).state).toBe('read_only')
    expect(moduleAccess(paid, at(2 * DAY), 10).state).toBe('grace')
    expect(moduleAccess(paid, at(1), 0).state).toBe('read_only')
  })

  it('el estado avanza sin saltos: activo → gracia → solo lectura, y nunca vuelve atrás con el tiempo', () => {
    const order = { active: 0, grace: 1, read_only: 2 } as const
    let last = 0
    for (let h = -72; h <= 24 * 10; h += 6) {
      const state = access(at(h * 60 * 60 * 1000)).state as keyof typeof order
      expect(order[state]).toBeGreaterThanOrEqual(last)
      last = order[state]
    }
    expect(last).toBe(2)
  })
})
