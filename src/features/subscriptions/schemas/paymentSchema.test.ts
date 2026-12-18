import { describe, expect, it } from 'vitest'
import { SimulatePaymentSchema, StartCheckoutSchema } from './paymentSchema'

const ORG = '11111111-1111-4111-8111-111111111111'
const ok = { organizationId: ORG, modules: ['pos'], months: 1 }

describe('StartCheckoutSchema', () => {
  it('acepta una petición válida', () => {
    expect(StartCheckoutSchema.safeParse(ok).success).toBe(true)
    expect(StartCheckoutSchema.safeParse({ ...ok, modules: ['pos', 'gestion', 'finanzas'], months: 12 }).success).toBe(true)
  })

  it.each([
    ['empresa que no es un UUID', { organizationId: 'abc' }],
    ['sin empresa', { organizationId: undefined }],
    ['sin módulos', { modules: [] }],
    ['demasiados módulos', { modules: Array.from({ length: 11 }, () => 'pos') }],
    ['un módulo con nombre larguísimo', { modules: ['x'.repeat(31)] }],
    ['módulos que no son una lista', { modules: 'pos' }],
    ['0 meses', { months: 0 }],
    ['13 meses', { months: 13 }],
    ['meses fraccionarios', { months: 1.5 }],
    ['meses como texto', { months: '3' }],
    ['meses negativos', { months: -1 }],
  ])('rechaza %s', (_name, override) => {
    expect(StartCheckoutSchema.safeParse({ ...ok, ...override }).success).toBe(false)
  })

  it('descarta campos que no conoce: un precio mandado por el navegador no pasa', () => {
    const parsed = StartCheckoutSchema.safeParse({ ...ok, total: 1, price: 1, currency: 'USD' })
    expect(parsed.success).toBe(true)
    expect(parsed.data).toEqual(ok)
  })
})

describe('SimulatePaymentSchema', () => {
  it('acepta aprobar y rechazar', () => {
    expect(SimulatePaymentSchema.safeParse({ orderId: ORG, outcome: 'approved' }).success).toBe(true)
    expect(SimulatePaymentSchema.safeParse({ orderId: ORG, outcome: 'rejected' }).success).toBe(true)
  })

  it.each([[{ orderId: 'x', outcome: 'approved' }], [{ orderId: ORG, outcome: 'paid' }], [{ orderId: null, outcome: null }], [{}]])('rechaza %o', (input) => {
    expect(SimulatePaymentSchema.safeParse(input).success).toBe(false)
  })
})
