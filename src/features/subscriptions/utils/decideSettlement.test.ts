import { describe, expect, it } from 'vitest'
import type { ModuleOrder, PaymentEvent } from '../payments/types'
import type { OrderStatus } from '../types/subscription'
import { decideSettlement } from './decideSettlement'

const order = (over: Partial<Pick<ModuleOrder, 'status' | 'provider' | 'providerReference' | 'totalAmount' | 'currency'>> = {}) => ({
  status: 'pending' as OrderStatus, provider: 'flow', providerReference: 'tx-1', totalAmount: 24980, currency: 'CLP', ...over,
})
const event = (over: Partial<PaymentEvent> = {}): PaymentEvent => ({
  provider: 'flow', reference: 'tx-1', orderId: 'o-1', outcome: 'approved', amount: 24980, currency: 'CLP', ...over,
})
const decide = (o = order(), e = event()) => decideSettlement(o, e)

describe('decideSettlement · pago aprobado', () => {
  it('una orden pendiente con todo coincidente se activa', () => {
    expect(decide()).toEqual({ action: 'activate' })
  })

  it('una orden que aún no conoce su referencia (el aviso llegó antes) también se activa', () => {
    expect(decide(order({ providerReference: null }))).toEqual({ action: 'activate' })
  })

  it('un aviso repetido de una orden ya pagada no hace nada', () => {
    expect(decide(order({ status: 'paid' }))).toEqual({ action: 'noop' })
  })

  it.each(['failed', 'expired', 'canceled'] as const)('un pago aprobado de una orden %s requiere revisión humana', (status) => {
    expect(decide(order({ status }))).toEqual({ action: 'review' })
  })

  it('un monto distinto, aunque sea por un peso, no se acepta', () => {
    for (const amount of [24979, 24981, 0, 1, 249800]) {
      expect(decide(order(), event({ amount })), String(amount)).toMatchObject({ action: 'mismatch', reason: expect.stringContaining('monto') })
    }
  })

  it('una moneda distinta no se acepta', () => {
    expect(decide(order(), event({ currency: 'USD' }))).toMatchObject({ action: 'mismatch', reason: expect.stringContaining('moneda') })
  })

  it('otro proveedor no se acepta', () => {
    expect(decide(order(), event({ provider: 'otro' }))).toMatchObject({ action: 'mismatch', reason: expect.stringContaining('proveedor') })
  })

  it('otra referencia no se acepta', () => {
    expect(decide(order(), event({ reference: 'tx-999' }))).toMatchObject({ action: 'mismatch', reason: expect.stringContaining('referencia') })
  })

  it('una incoherencia se rechaza aunque la orden ya esté pagada o cerrada: nunca se tolera', () => {
    for (const status of ['paid', 'failed', 'expired', 'canceled'] as const) {
      expect(decide(order({ status }), event({ amount: 1 })).action, status).toBe('mismatch')
    }
  })
})

describe('decideSettlement · pago rechazado', () => {
  const rejected = (o = order(), over: Partial<PaymentEvent> = {}) => decideSettlement(o, event({ outcome: 'rejected', ...over }))

  it('una orden pendiente pasa a fallida', () => {
    expect(rejected()).toEqual({ action: 'fail' })
  })

  it.each(['paid', 'failed', 'expired', 'canceled'] as const)('con la orden %s no hace nada (un rechazo tardío no deshace un pago)', (status) => {
    expect(rejected(order({ status }))).toEqual({ action: 'noop' })
  })

  it('un rechazo de otro proveedor o con otra referencia tampoco se acepta', () => {
    expect(rejected(order(), { provider: 'otro' }).action).toBe('mismatch')
    expect(rejected(order(), { reference: 'tx-999' }).action).toBe('mismatch')
  })

  it('el monto no importa en un rechazo: no se mueve dinero', () => {
    expect(rejected(order(), { amount: 1, currency: 'USD' })).toEqual({ action: 'fail' })
  })
})
