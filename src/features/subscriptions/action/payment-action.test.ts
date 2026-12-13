import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settlement } from '../payments/types'
import { simulatePaymentAction, startCheckoutAction } from './payment-action'

const { startCheckout, simulate, getAuthUserId, revalidatePath, revalidateShell, redirect } = vi.hoisted(() => ({
  startCheckout: vi.fn(),
  simulate: vi.fn(),
  getAuthUserId: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateShell: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(`NEXT_REDIRECT:${path}`) }), // redirect real funciona lanzando
}))

vi.mock('../services/PaymentService', () => ({ paymentService: { startCheckout, simulate } }))
vi.mock('@/lib/supabase/get-user-id', () => ({ getAuthUserId, getVerifiedUserId: getAuthUserId }))
vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('@/lib/revalidate-shell', () => ({ revalidateShell }))
vi.mock('next/navigation', () => ({ redirect }))

const ORG = '11111111-1111-4111-8111-111111111111'
const ORDER = '33333333-3333-4333-8333-333333333333'
let logged: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  for (const fn of [startCheckout, simulate, revalidatePath, revalidateShell]) fn.mockReset()
  getAuthUserId.mockReset().mockResolvedValue('user-1')
  redirect.mockClear()
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => logged.mockRestore())

describe('startCheckoutAction', () => {
  const input = { organizationId: ORG, modules: ['pos', 'gestion'], months: 3 }

  it('con sesión y datos válidos devuelve adónde pagar', async () => {
    startCheckout.mockResolvedValue({ checkoutUrl: '/pago/simulado/o-1' })
    expect(await startCheckoutAction(input)).toEqual({ error: '', checkoutUrl: '/pago/simulado/o-1' })
    expect(startCheckout).toHaveBeenCalledWith('user-1', ORG, { modules: ['pos', 'gestion'], months: 3 })
  })

  it('el usuario sale de la sesión, no de lo que mande el navegador', async () => {
    startCheckout.mockResolvedValue({ checkoutUrl: '/x' })
    await startCheckoutAction({ ...input, userId: 'otro' } as never)
    expect(startCheckout.mock.calls[0][0]).toBe('user-1')
  })

  it('datos inválidos no llegan al servicio', async () => {
    expect(await startCheckoutAction({ ...input, months: 0 })).toEqual({ error: 'Datos inválidos', checkoutUrl: '' })
    expect(await startCheckoutAction({ ...input, organizationId: 'x' })).toEqual({ error: 'Datos inválidos', checkoutUrl: '' })
    expect(await startCheckoutAction({ ...input, modules: [] })).toEqual({ error: 'Datos inválidos', checkoutUrl: '' })
    expect(startCheckout).not.toHaveBeenCalled()
  })

  it('un precio que mande el navegador se descarta antes de llegar al servicio', async () => {
    startCheckout.mockResolvedValue({ checkoutUrl: '/x' })
    await startCheckoutAction({ ...input, total: 1 } as never)
    expect(startCheckout.mock.calls[0][2]).toEqual({ modules: ['pos', 'gestion'], months: 3 })
  })

  it('sin sesión no hace nada', async () => {
    getAuthUserId.mockResolvedValue(undefined)
    expect(await startCheckoutAction(input)).toEqual({ error: 'Sesión no válida', checkoutUrl: '' })
    expect(startCheckout).not.toHaveBeenCalled()
  })

  it('el motivo de un rechazo del servicio llega tal cual, sin dirección de pago', async () => {
    startCheckout.mockResolvedValue({ error: 'Solo el propietario de la empresa puede contratar o renovar módulos' })
    expect(await startCheckoutAction(input)).toEqual({ error: 'Solo el propietario de la empresa puede contratar o renovar módulos', checkoutUrl: '' })
  })

  it('un error inesperado se registra y la persona recibe un mensaje genérico, sin detalles', async () => {
    startCheckout.mockRejectedValue(new Error('password=secreto en la cadena de conexión'))
    const result = await startCheckoutAction(input)
    expect(result).toEqual({ error: 'No se pudo iniciar el pago. Inténtalo de nuevo', checkoutUrl: '' })
    expect(JSON.stringify(result)).not.toMatch(/secreto/)
    expect(logged).toHaveBeenCalled()
  })

  it('no refresca nada: aún no cambió ningún módulo', async () => {
    startCheckout.mockResolvedValue({ checkoutUrl: '/x' })
    await startCheckoutAction(input)
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(revalidateShell).not.toHaveBeenCalled()
  })
})

describe('simulatePaymentAction', () => {
  const form = (orderId: unknown = ORDER, outcome: unknown = 'approved') => {
    const data = new FormData()
    if (orderId !== null) data.set('orderId', String(orderId))
    if (outcome !== null) data.set('outcome', String(outcome))
    return data
  }
  const activated: Settlement = { result: 'activated', paidAt: new Date(), activated: [] }
  const run = (data: FormData) => simulatePaymentAction(data).then(() => 'sin redirección', (e: Error) => e.message)

  it('aprobado: refresca la suscripción y el layout y vuelve a la suscripción de la empresa', async () => {
    simulate.mockResolvedValue({ returnPath: '/dashboard/acme/configuracion/suscripcion?pago=o-1', settlement: activated })
    expect(await run(form())).toBe('NEXT_REDIRECT:/dashboard/acme/configuracion/suscripcion?pago=o-1')
    expect(simulate).toHaveBeenCalledWith('user-1', ORDER, 'approved')
    expect(revalidatePath).toHaveBeenCalledWith('/dashboard/[slug]/configuracion/suscripcion', 'page')
    expect(revalidateShell).toHaveBeenCalledTimes(1)
  })

  it('rechazado: pasa el resultado elegido', async () => {
    simulate.mockResolvedValue({ returnPath: '/dashboard/acme/x', settlement: { result: 'rejected' } })
    await run(form(ORDER, 'rejected'))
    expect(simulate).toHaveBeenCalledWith('user-1', ORDER, 'rejected')
  })

  it('con un error del servicio vuelve a la página de pago mostrando el motivo, y no refresca nada', async () => {
    simulate.mockResolvedValue({ error: 'Solo el propietario de la empresa puede contratar o renovar módulos' })
    expect(await run(form())).toBe(`NEXT_REDIRECT:/pago/simulado/${ORDER}?error=${encodeURIComponent('Solo el propietario de la empresa puede contratar o renovar módulos')}`)
    expect(revalidatePath).not.toHaveBeenCalled()
    expect(revalidateShell).not.toHaveBeenCalled()
  })

  it('un error inesperado se registra y se muestra un mensaje genérico', async () => {
    simulate.mockRejectedValue(new Error('detalle interno'))
    const target = await run(form())
    expect(target).toBe(`NEXT_REDIRECT:/pago/simulado/${ORDER}?error=${encodeURIComponent('No se pudo procesar el pago simulado')}`)
    expect(target).not.toMatch(/detalle/)
    expect(logged).toHaveBeenCalled()
  })

  it('sin sesión va al inicio de sesión y no toca nada', async () => {
    getAuthUserId.mockResolvedValue(undefined)
    expect(await run(form())).toBe('NEXT_REDIRECT:/auth/login')
    expect(simulate).not.toHaveBeenCalled()
  })

  it.each([
    ['una orden que no es un UUID', form('x')],
    ['sin orden', form(null)],
    ['un resultado inventado', form(ORDER, 'paid')],
    ['sin resultado', form(ORDER, null)],
  ])('%s se rechaza antes de llegar al servicio', async (_name, data) => {
    expect(await run(data)).toBe('NEXT_REDIRECT:/')
    expect(simulate).not.toHaveBeenCalled()
  })
})
