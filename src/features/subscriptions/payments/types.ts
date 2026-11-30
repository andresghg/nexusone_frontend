import type { ModuleOrderItem } from '@/db/schema/payments'
import type { OrderStatus } from '../types/subscription'

export type CheckoutRequest = {
  orderId: string
  amount: number // entero en la unidad de la moneda
  currency: string
  description: string
  returnUrl: string // adónde vuelve la persona después de pagar
}

export type CheckoutResult = {
  reference: string // identificador de la transacción en el proveedor
  checkoutUrl: string // adónde enviar a la persona a pagar
}

/** Lo que el proveedor avisa de un pago, ya verificado y traducido a nuestros términos. */
export type PaymentEvent = {
  provider: string
  reference: string
  orderId: string
  outcome: 'approved' | 'rejected'
  amount: number
  currency: string
}

/**
 * Lo que hay que escribir para conectar una pasarela real (Flow, Webpay, Mercado Pago…):
 * crear el cobro y, cuando el proveedor avisa, verificar la autenticidad del aviso y traducirlo.
 */
export interface PaymentProvider {
  readonly name: string
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>
  /** Verifica la firma del aviso y lo traduce. Si no es auténtico o no se entiende, devuelve un error: nunca activa nada. */
  parseNotification(request: { body: string; headers: Headers }): Promise<{ event: PaymentEvent } | { error: string }>
}

/** Una orden tal como está guardada. */
export type ModuleOrder = {
  id: string
  organizationId: string
  status: OrderStatus
  currency: string
  totalAmount: number
  months: number
  items: ModuleOrderItem[]
  provider: string
  providerReference: string | null
  createdAt: Date
  expiresAt: Date
  paidAt: Date | null
}

export type Settlement =
  | { result: 'activated'; paidAt: Date; activated: { module: string; paidUntil: Date | null }[] }
  | { result: 'rejected' }
  | { result: 'already_processed' } // aviso repetido o fuera de orden: no se cambia nada
  | { result: 'not_found' }
  | { result: 'mismatch'; reason: string } // proveedor, referencia, monto o moneda no coinciden: no se activa nada
  | { result: 'needs_review'; status: OrderStatus } // llegó un pago aprobado para una orden ya cerrada: lo revisa una persona
