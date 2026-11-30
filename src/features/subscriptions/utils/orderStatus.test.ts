import { describe, expect, it } from 'vitest'
import { ORDER_TTL_HOURS } from '../constants'
import { ORDER_STATUSES, type OrderStatus } from '../types/subscription'
import { canTransition, isFinalStatus, isOrderExpired, orderExpiresAt } from './orderStatus'

describe('estados de la orden', () => {
  it('una orden pendiente puede pagarse, fallar, vencer o cancelarse', () => {
    for (const to of ['paid', 'failed', 'expired', 'canceled'] as const) expect(canTransition('pending', to)).toBe(true)
  })

  it('un estado final no cambia a ningún otro, ni a sí mismo', () => {
    for (const from of ['paid', 'failed', 'expired', 'canceled'] as const) {
      expect(isFinalStatus(from)).toBe(true)
      for (const to of ORDER_STATUSES) expect(canTransition(from, to), `${from} → ${to}`).toBe(false)
    }
  })

  it('pendiente no es final y no pasa a pendiente', () => {
    expect(isFinalStatus('pending')).toBe(false)
    expect(canTransition('pending', 'pending')).toBe(false)
  })

  it('todos los estados están contemplados', () => {
    const known: OrderStatus[] = ['pending', 'paid', 'failed', 'expired', 'canceled']
    expect([...ORDER_STATUSES].sort()).toEqual(known.sort())
  })

  it('la orden vence a las horas configuradas, y el instante exacto ya cuenta como vencida', () => {
    const created = new Date('2026-11-27T10:00:00Z')
    const expires = orderExpiresAt(created)
    expect(expires.getTime() - created.getTime()).toBe(ORDER_TTL_HOURS * 3_600_000)
    expect(isOrderExpired(expires, new Date(expires.getTime() - 1))).toBe(false)
    expect(isOrderExpired(expires, expires)).toBe(true)
  })
})
