import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakePaymentProvider } from './FakePaymentProvider'
import { handleNotification } from './handleNotification'
import type { PaymentEvent, PaymentProvider, Settlement } from './types'

const event: PaymentEvent = { provider: 'flow', reference: 'tx-1', orderId: 'o-1', outcome: 'approved', amount: 24980, currency: 'CLP' }
const request = { body: '{"token":"abc"}', headers: new Headers({ 'x-signature': 'firma' }) }

function setup(over: { parse?: PaymentProvider['parseNotification']; settlement?: Settlement | Error; provider?: PaymentProvider | null } = {}) {
  const parseNotification = vi.fn(over.parse ?? (async () => ({ event })))
  const provider: PaymentProvider | null = over.provider === undefined ? { name: 'flow', createCheckout: vi.fn(), parseNotification } : over.provider
  const confirm = vi.fn(async (): Promise<Settlement> => {
    if (over.settlement instanceof Error) throw over.settlement
    return over.settlement ?? { result: 'activated', paidAt: new Date(), activated: [] }
  })
  const onChanged = vi.fn()
  return { provider, parseNotification, confirm, onChanged, call: (name = 'flow') => handleNotification(name, request, { provider, confirm, onChanged }) }
}
const read = async (response: Response) => ({ status: response.status, body: await response.json() })

let logged: ReturnType<typeof vi.spyOn>
beforeEach(() => { logged = vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => logged.mockRestore())

describe('handleNotification · quién puede llamar', () => {
  it('sin proveedor configurado responde 404 y no procesa nada', async () => {
    const s = setup({ provider: null })
    expect((await read(await s.call())).status).toBe(404)
    expect(s.confirm).not.toHaveBeenCalled()
  })

  it('un nombre que no es el del proveedor configurado responde 404', async () => {
    const s = setup()
    expect((await read(await s.call('otro'))).status).toBe(404)
    expect(s.parseNotification).not.toHaveBeenCalled()
    expect(s.confirm).not.toHaveBeenCalled()
  })

  it('el proveedor simulado nunca recibe avisos por internet, ni nombrándolo', async () => {
    const s = setup({ provider: new FakePaymentProvider() })
    expect((await read(await s.call('fake'))).status).toBe(404)
    expect(s.confirm).not.toHaveBeenCalled()
  })
})

describe('handleNotification · autenticidad', () => {
  it('entrega al proveedor el cuerpo y las cabeceras para que verifique la firma', async () => {
    const s = setup()
    await s.call()
    expect(s.parseNotification).toHaveBeenCalledWith(request)
  })

  it('un aviso con firma inválida (o ilegible) responde 400 y no activa nada', async () => {
    const s = setup({ parse: async () => ({ error: 'Firma inválida' }) })
    const response = await read(await s.call())
    expect(response).toEqual({ status: 400, body: { error: 'Aviso no válido' } })
    expect(s.confirm).not.toHaveBeenCalled()
    expect(s.onChanged).not.toHaveBeenCalled()
  })

  it('no filtra al exterior por qué falló la verificación', async () => {
    const s = setup({ parse: async () => ({ error: 'La firma esperada era 9f2c… (detalle interno)' }) })
    expect(JSON.stringify((await read(await s.call())).body)).not.toMatch(/9f2c|firma esperada/)
  })

  it('si el adaptador lanza una excepción también responde 400, sin activar', async () => {
    const s = setup({ parse: async () => { throw new Error('JSON roto') } })
    expect((await read(await s.call())).status).toBe(400)
    expect(s.confirm).not.toHaveBeenCalled()
  })
})

describe('handleNotification · resultado', () => {
  it('pago aprobado: 200, aplica el aviso verificado y refresca las pantallas', async () => {
    const s = setup()
    expect(await read(await s.call())).toEqual({ status: 200, body: { ok: true, result: 'activated' } })
    expect(s.confirm).toHaveBeenCalledWith(event)
    expect(s.onChanged).toHaveBeenCalledTimes(1)
  })

  it('pago rechazado: 200 y refresca', async () => {
    const s = setup({ settlement: { result: 'rejected' } })
    expect(await read(await s.call())).toEqual({ status: 200, body: { ok: true, result: 'rejected' } })
    expect(s.onChanged).toHaveBeenCalledTimes(1)
  })

  it('aviso repetido: 200 (el proveedor deja de insistir) y no refresca nada', async () => {
    const s = setup({ settlement: { result: 'already_processed' } })
    expect(await read(await s.call())).toEqual({ status: 200, body: { ok: true, result: 'already_processed' } })
    expect(s.onChanged).not.toHaveBeenCalled()
  })

  it.each<Settlement>([
    { result: 'mismatch', reason: 'El monto no coincide con el de la orden' },
    { result: 'needs_review', status: 'failed' },
    { result: 'not_found' },
  ])('un aviso incoherente (%o) responde 422: reintentar no lo arregla', async (settlement) => {
    const s = setup({ settlement })
    const response = await read(await s.call())
    expect(response.status).toBe(422)
    expect(response.body).toEqual({ ok: false, result: settlement.result })
    expect(JSON.stringify(response.body)).not.toMatch(/monto/) // el detalle queda en el registro, no en la respuesta
    expect(s.onChanged).not.toHaveBeenCalled()
  })

  it('si falla la base responde 500 para que el proveedor reintente, y deja constancia', async () => {
    const s = setup({ settlement: new Error('base caída') })
    expect(await read(await s.call())).toEqual({ status: 500, body: { error: 'No se pudo procesar el aviso' } })
    expect(logged).toHaveBeenCalled()
    expect(s.onChanged).not.toHaveBeenCalled()
  })

  it('un solo aviso se confirma una sola vez', async () => {
    const s = setup()
    await s.call()
    expect(s.confirm).toHaveBeenCalledTimes(1)
  })
})
