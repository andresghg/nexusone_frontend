import type { ModuleOrder, PaymentEvent } from '../payments/types'

export type SettlementDecision =
  | { action: 'activate' } // pago aprobado de una orden pendiente
  | { action: 'fail' } // pago rechazado de una orden pendiente
  | { action: 'noop' } // aviso repetido o fuera de orden
  | { action: 'review' } // pago aprobado de una orden ya cerrada (no pagada)
  | { action: 'mismatch'; reason: string }

type OrderFacts = Pick<ModuleOrder, 'status' | 'provider' | 'providerReference' | 'totalAmount' | 'currency'>

/**
 * Qué hacer con un aviso de pago. Es la regla que protege el dinero: solo se activa si el aviso viene del
 * proveedor de la orden, es de la misma transacción y por exactamente el monto y la moneda cobrados.
 * Repetir un aviso es inofensivo (noop). Una orden se vence solo "de palabra": si el pago llega tarde se acepta.
 */
export function decideSettlement(order: OrderFacts, event: PaymentEvent): SettlementDecision {
  if (event.provider !== order.provider) return { action: 'mismatch', reason: 'El proveedor no coincide con el de la orden' }
  if (order.providerReference && order.providerReference !== event.reference) {
    return { action: 'mismatch', reason: 'La referencia no coincide con la de la orden' }
  }

  if (event.outcome === 'rejected') {
    return order.status === 'pending' ? { action: 'fail' } : { action: 'noop' }
  }

  if (event.currency !== order.currency) return { action: 'mismatch', reason: 'La moneda no coincide con la de la orden' }
  if (event.amount !== order.totalAmount) return { action: 'mismatch', reason: 'El monto no coincide con el de la orden' }

  switch (order.status) {
    case 'pending':
      return { action: 'activate' }
    case 'paid':
      return { action: 'noop' }
    default:
      return { action: 'review' }
  }
}
