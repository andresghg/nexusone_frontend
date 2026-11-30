import { describe, expect, it } from 'vitest'
import { FakePaymentProvider } from './FakePaymentProvider'
import { resolvePaymentProvider } from './providers'

describe('resolvePaymentProvider', () => {
  it('en desarrollo, sin configurar, usa el simulado', () => {
    expect(resolvePaymentProvider({ NODE_ENV: 'development' })).toBeInstanceOf(FakePaymentProvider)
    expect(resolvePaymentProvider({})).toBeInstanceOf(FakePaymentProvider)
    expect(resolvePaymentProvider({ NODE_ENV: 'test' })).toBeInstanceOf(FakePaymentProvider)
  })

  it('en desarrollo acepta pedir el simulado por nombre, sin importar mayúsculas ni espacios', () => {
    expect(resolvePaymentProvider({ NODE_ENV: 'development', PAYMENT_PROVIDER: ' Fake ' })).toBeInstanceOf(FakePaymentProvider)
  })

  it('EN PRODUCCIÓN el simulado nunca se usa: ni por defecto ni pidiéndolo', () => {
    expect(resolvePaymentProvider({ NODE_ENV: 'production' })).toBeNull()
    expect(resolvePaymentProvider({ NODE_ENV: 'production', PAYMENT_PROVIDER: 'fake' })).toBeNull()
    expect(resolvePaymentProvider({ NODE_ENV: 'production', PAYMENT_PROVIDER: 'FAKE' })).toBeNull()
  })

  it('un proveedor que aún no existe deja el pago apagado, en cualquier entorno', () => {
    expect(resolvePaymentProvider({ NODE_ENV: 'development', PAYMENT_PROVIDER: 'flow' })).toBeNull()
    expect(resolvePaymentProvider({ NODE_ENV: 'production', PAYMENT_PROVIDER: 'flow' })).toBeNull()
  })
})

describe('FakePaymentProvider', () => {
  const provider = new FakePaymentProvider()
  const order = { id: 'o-1', currency: 'CLP', totalAmount: 24980 }

  it('el checkout lleva a la página simulada de esa orden y la referencia deriva de su id', async () => {
    expect(await provider.createCheckout({ orderId: 'o-1', amount: 24980, currency: 'CLP', description: 'x', returnUrl: '/r' })).toEqual({
      reference: 'fake-o-1', checkoutUrl: '/pago/simulado/o-1',
    })
  })

  it('el aviso aprobado coincide exactamente con lo cobrado', () => {
    expect(provider.eventFor(order, 'approved')).toEqual({ provider: 'fake', reference: 'fake-o-1', orderId: 'o-1', outcome: 'approved', amount: 24980, currency: 'CLP' })
    expect(provider.eventFor(order, 'rejected').outcome).toBe('rejected')
  })

  it('no acepta avisos externos', async () => {
    expect(await provider.parseNotification()).toHaveProperty('error')
  })
})
