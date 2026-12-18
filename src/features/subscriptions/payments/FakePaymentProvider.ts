import type { CheckoutRequest, CheckoutResult, ModuleOrder, PaymentEvent, PaymentProvider } from './types'

export const FAKE_PROVIDER = 'fake'

/**
 * Proveedor de pago de mentira, SOLO para desarrollo y pruebas: no cobra nada. Manda a una página propia donde
 * se elige "aprobar" o "rechazar". Nunca se activa en producción (ver resolvePaymentProvider).
 */
export class FakePaymentProvider implements PaymentProvider {
  readonly name = FAKE_PROVIDER

  async createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    return { reference: `fake-${request.orderId}`, checkoutUrl: `/pago/simulado/${request.orderId}` }
  }

  // No hay servidor externo que avise: el resultado lo elige la persona en la página simulada
  async parseNotification(): Promise<{ error: string }> {
    return { error: 'El proveedor simulado no recibe avisos externos' }
  }

  /** El aviso que mandaría el proveedor para esta orden, con el resultado elegido. */
  eventFor(order: Pick<ModuleOrder, 'id' | 'currency' | 'totalAmount'>, outcome: PaymentEvent['outcome']): PaymentEvent {
    return {
      provider: this.name,
      reference: `fake-${order.id}`,
      orderId: order.id,
      outcome,
      amount: order.totalAmount,
      currency: order.currency,
    }
  }
}
