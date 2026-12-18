import { FakePaymentProvider, FAKE_PROVIDER } from './FakePaymentProvider'
import type { PaymentProvider } from './types'

type Env = { PAYMENT_PROVIDER?: string; NODE_ENV?: string }

/**
 * Proveedor de pago según el entorno. Pasos de seguridad:
 * - El simulado NUNCA se usa en producción, ni pidiéndolo expresamente: no cobraría y activaría módulos gratis.
 * - En producción, sin un proveedor real configurado, el pago en línea queda apagado (null).
 * - Para conectar uno real: crear su adaptador (PaymentProvider) y registrarlo aquí.
 */
export function resolvePaymentProvider(env: Env): PaymentProvider | null {
  const requested = env.PAYMENT_PROVIDER?.trim().toLowerCase()
  const production = env.NODE_ENV === 'production'

  if (!requested) return production ? null : new FakePaymentProvider()
  if (requested === FAKE_PROVIDER) return production ? null : new FakePaymentProvider()
  return null // un proveedor que aún no está implementado
}
