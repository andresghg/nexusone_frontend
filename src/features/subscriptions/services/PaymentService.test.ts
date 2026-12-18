import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Access } from '@/features/organization/services/AccessService'
import type { OrganizationWithRole } from '@/features/organization/services/OrganizationRepository'
import { MODULE_CATALOG } from '../catalog'
import { FakePaymentProvider } from '../payments/FakePaymentProvider'
import type { CheckoutResult, ModuleOrder, PaymentEvent, PaymentProvider, Settlement } from '../payments/types'
import type { ModuleRecord } from '../types/subscription'
import type { IModuleOrderRepository, NewOrder } from './ModuleOrderRepository'
import { PaymentService } from './PaymentService'

const NOW = new Date('2026-11-27T15:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const ORG = 'org-1'
const price = (k: 'pos' | 'gestion' | 'finanzas') => MODULE_CATALOG[k].monthlyPrice

const storedOrder = (over: Partial<ModuleOrder> = {}): ModuleOrder => ({
  id: 'order-1', organizationId: ORG, status: 'pending', currency: 'CLP', totalAmount: price('pos'), months: 1,
  items: [{ module: 'pos', name: 'POS', unitPrice: price('pos'), amount: price('pos') }],
  provider: 'fake', providerReference: null, createdAt: NOW, expiresAt: new Date(NOW.getTime() + DAY), paidAt: null, ...over,
})

type Setup = { role?: string | null; records?: ModuleRecord[]; provider?: PaymentProvider | null; stored?: ModuleOrder | undefined; slug?: string | null; siteUrl?: string }
function setup(over: Setup = {}) {
  const provider = over.provider === undefined ? new FakePaymentProvider() : over.provider
  const created: NewOrder[] = []
  const orders = {
    create: vi.fn(async (order: NewOrder) => { created.push(order); return storedOrder({ ...order, id: 'order-1', createdAt: NOW }) }),
    findById: vi.fn(async () => ('stored' in over ? over.stored : storedOrder())),
    setProviderReference: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    findRecent: vi.fn(async () => []),
    settle: vi.fn(async (_event: PaymentEvent, _now: Date): Promise<Settlement> => ({ result: 'already_processed' })),
  } satisfies IModuleOrderRepository
  const role = over.role === undefined ? 'owner' : over.role
  const authorize = vi.fn(async (_u: string, org: string) => (role ? ({ organizationId: org, role, permissions: [] } as Access) : null))
  const organizations = {
    findModules: vi.fn(async () => over.records ?? []),
    findByUserAndId: vi.fn(async () => (over.slug === null ? undefined : ({ id: ORG, slug: over.slug ?? 'acme', role: 'owner' } as OrganizationWithRole))),
  }
  const service = new PaymentService(orders, organizations, { authorize }, provider, over.siteUrl ?? 'https://app.nexusone.cl', () => NOW)
  return { service, orders, organizations, authorize, created, provider }
}
const buy = (s: ReturnType<typeof setup>, modules: string[] = ['pos'], months = 1) => s.service.startCheckout('u1', ORG, { modules, months })

let logged: ReturnType<typeof vi.spyOn>
beforeEach(() => { logged = vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => logged.mockRestore())

describe('PaymentService.startCheckout · quién y qué', () => {
  it('sin proveedor de pago configurado no crea nada', async () => {
    const s = setup({ provider: null })
    expect(await buy(s)).toEqual({ error: 'El pago en línea no está disponible por ahora' })
    expect(s.orders.create).not.toHaveBeenCalled()
    expect(s.authorize).not.toHaveBeenCalled()
  })

  it('sin permiso sobre la suscripción no crea nada', async () => {
    const s = setup({ role: null })
    expect(await buy(s)).toEqual({ error: 'No tienes permisos para administrar la suscripción' })
    expect(s.authorize).toHaveBeenCalledWith('u1', ORG, 'config.suscripcion.read')
    expect(s.orders.create).not.toHaveBeenCalled()
  })

  it.each(['admin', 'member'])('el rol %s no puede pagar', async (role) => {
    const s = setup({ role })
    expect(await buy(s)).toEqual({ error: 'Solo el propietario de la empresa puede contratar o renovar módulos' })
    expect(s.orders.create).not.toHaveBeenCalled()
  })

  it.each([
    ['sin módulos', [], 1, 'Elige al menos un módulo'],
    ['un módulo que no se vende', ['pos', 'hacker'], 1, 'Uno de los módulos elegidos no está disponible'],
    ['meses fuera de rango', ['pos'], 13, 'El período debe ser de 1 a 12 meses'],
    ['meses fraccionarios', ['pos'], 1.5, 'El período debe ser de 1 a 12 meses'],
  ])('rechaza %s antes de crear la orden', async (_name, modules, months, error) => {
    const s = setup()
    expect(await buy(s, modules, months)).toEqual({ error })
    expect(s.orders.create).not.toHaveBeenCalled()
  })

  it('no cobra un módulo que no vence, y lo nombra', async () => {
    const s = setup({ records: [{ moduleKey: 'pos', enabled: true, paidUntil: null }] })
    expect(await buy(s, ['pos'])).toEqual({ error: 'POS no necesita pago: no tiene vencimiento' })
    expect(await buy(setup({ records: [{ moduleKey: 'pos', enabled: true, paidUntil: null }, { moduleKey: 'gestion', enabled: true, paidUntil: null }] }), ['pos', 'gestion'])).toEqual({
      error: 'POS y Gestión no necesitan pago: no tienen vencimiento',
    })
    expect(s.orders.create).not.toHaveBeenCalled()
  })

  it('con un módulo permanente y otro por pagar, se rechaza todo (no se cobra a medias)', async () => {
    const s = setup({ records: [{ moduleKey: 'pos', enabled: true, paidUntil: null }] })
    expect((await buy(s, ['pos', 'gestion']))).toHaveProperty('error')
    expect(s.orders.create).not.toHaveBeenCalled()
  })

  it('renovar un módulo ya pagado (con fecha) sí se permite', async () => {
    const s = setup({ records: [{ moduleKey: 'pos', enabled: true, paidUntil: new Date(NOW.getTime() + 20 * DAY) }] })
    expect(await buy(s, ['pos'])).toHaveProperty('checkoutUrl')
  })
})

describe('PaymentService.startCheckout · la orden', () => {
  it('guarda lo cobrado: el total y las líneas salen del catálogo, no del navegador', async () => {
    const s = setup()
    await buy(s, ['finanzas', 'pos'], 3)
    expect(s.created).toHaveLength(1)
    expect(s.created[0]).toMatchObject({
      organizationId: ORG, currency: 'CLP', months: 3, provider: 'fake', createdBy: 'u1',
      totalAmount: (price('pos') + price('finanzas')) * 3,
      items: [
        { module: 'pos', name: 'POS', unitPrice: price('pos'), amount: price('pos') * 3 },
        { module: 'finanzas', name: 'Finanzas', unitPrice: price('finanzas'), amount: price('finanzas') * 3 },
      ],
    })
  })

  it('la orden vence 24 horas después de crearse', async () => {
    const s = setup()
    await buy(s)
    expect(s.created[0].expiresAt).toEqual(new Date(NOW.getTime() + DAY))
  })

  it('un módulo repetido se cobra una vez', async () => {
    const s = setup()
    await buy(s, ['pos', 'pos'])
    expect(s.created[0].items).toHaveLength(1)
    expect(s.created[0].totalAmount).toBe(price('pos'))
  })

  it('pide el cobro al proveedor por el monto exacto de la orden y con la dirección de vuelta de la empresa', async () => {
    const provider = new FakePaymentProvider()
    const create = vi.spyOn(provider, 'createCheckout')
    const s = setup({ provider, slug: 'mi-empresa', siteUrl: 'https://app.nexusone.cl/' })
    await buy(s, ['pos', 'gestion'], 2)
    expect(create).toHaveBeenCalledWith({
      orderId: 'order-1',
      amount: (price('pos') + price('gestion')) * 2,
      currency: 'CLP',
      description: 'NexusOne · POS y Gestión (2 meses)',
      returnUrl: 'https://app.nexusone.cl/dashboard/mi-empresa/configuracion/suscripcion?pago=order-1',
    })
  })

  it('describe un solo mes en singular', async () => {
    const provider = new FakePaymentProvider()
    const create = vi.spyOn(provider, 'createCheckout')
    await buy(setup({ provider }))
    expect(create.mock.calls[0][0].description).toBe('NexusOne · POS (1 mes)')
  })

  it('guarda la referencia del proveedor y devuelve adónde pagar', async () => {
    const s = setup()
    expect(await buy(s)).toEqual({ checkoutUrl: '/pago/simulado/order-1' })
    expect(s.orders.setProviderReference).toHaveBeenCalledWith('order-1', 'fake-order-1')
  })

  it('si el proveedor falla, cierra la orden como cancelada, avisa y deja constancia', async () => {
    const provider: PaymentProvider = {
      name: 'fake',
      createCheckout: vi.fn(async (): Promise<CheckoutResult> => { throw new Error('proveedor caído') }),
      parseNotification: vi.fn(),
    }
    const s = setup({ provider })
    expect(await buy(s)).toEqual({ error: 'No se pudo iniciar el pago. Inténtalo de nuevo' })
    expect(s.orders.cancel).toHaveBeenCalledWith('order-1')
    expect(s.orders.setProviderReference).not.toHaveBeenCalled()
    expect(logged).toHaveBeenCalled()
  })

  it('si además falla el cierre de la orden, igual devuelve el error al usuario', async () => {
    const provider: PaymentProvider = { name: 'fake', createCheckout: vi.fn(async () => { throw new Error('x') }), parseNotification: vi.fn() }
    const s = setup({ provider })
    s.orders.cancel.mockRejectedValue(new Error('base caída'))
    expect(await buy(s)).toEqual({ error: 'No se pudo iniciar el pago. Inténtalo de nuevo' })
  })

  it('si no se encuentra la empresa del usuario no crea la orden', async () => {
    const s = setup({ slug: null })
    expect(await buy(s)).toEqual({ error: 'No tienes permisos para administrar la suscripción' })
    expect(s.orders.create).not.toHaveBeenCalled()
  })
})

describe('PaymentService.confirm', () => {
  const event: PaymentEvent = { provider: 'fake', reference: 'r', orderId: 'order-1', outcome: 'approved', amount: 1, currency: 'CLP' }

  it('aplica el aviso con la hora actual y devuelve el resultado', async () => {
    const s = setup()
    const settlement: Settlement = { result: 'activated', paidAt: NOW, activated: [] }
    s.orders.settle.mockResolvedValue(settlement)
    expect(await s.service.confirm(event)).toBe(settlement)
    expect(s.orders.settle).toHaveBeenCalledWith(event, NOW)
  })

  it.each<Settlement>([
    { result: 'activated', paidAt: NOW, activated: [] },
    { result: 'rejected' },
    { result: 'already_processed' },
  ])('un aviso normal (%o) no genera alarma', async (settlement) => {
    const s = setup()
    s.orders.settle.mockResolvedValue(settlement)
    await s.service.confirm(event)
    expect(logged).not.toHaveBeenCalled()
  })

  it.each<Settlement>([
    { result: 'mismatch', reason: 'El monto no coincide con el de la orden' },
    { result: 'needs_review', status: 'failed' },
    { result: 'not_found' },
  ])('lo que requiere revisión (%o) queda en el registro con los datos para investigarlo', async (settlement) => {
    const s = setup()
    s.orders.settle.mockResolvedValue(settlement)
    expect(await s.service.confirm(event)).toBe(settlement)
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('revisión'), expect.objectContaining({ orderId: 'order-1', reference: 'r', settlement }))
  })

  it('si la base falla, el error sube para que el proveedor reintente el aviso', async () => {
    const s = setup()
    s.orders.settle.mockRejectedValue(new Error('base caída'))
    await expect(s.service.confirm(event)).rejects.toThrow('base caída')
  })
})

describe('PaymentService.simulate', () => {
  it('solo existe con el proveedor simulado', async () => {
    const real: PaymentProvider = { name: 'flow', createCheckout: vi.fn(), parseNotification: vi.fn() }
    const s = setup({ provider: real })
    expect(await s.service.simulate('u1', 'order-1', 'approved')).toEqual({ error: 'El pago en línea no está disponible por ahora' })
    expect(s.orders.settle).not.toHaveBeenCalled()
    expect(await setup({ provider: null }).service.simulate('u1', 'order-1', 'approved')).toHaveProperty('error')
  })

  it('el propietario aprueba: se envía el aviso exacto de la orden y vuelve a la suscripción', async () => {
    const s = setup({ stored: storedOrder({ totalAmount: 24980 }) })
    s.orders.settle.mockResolvedValue({ result: 'activated', paidAt: NOW, activated: [] })
    const result = await s.service.simulate('u1', 'order-1', 'approved')
    expect(s.orders.settle).toHaveBeenCalledWith(
      { provider: 'fake', reference: 'fake-order-1', orderId: 'order-1', outcome: 'approved', amount: 24980, currency: 'CLP' },
      NOW,
    )
    expect(result).toMatchObject({ returnPath: '/dashboard/acme/configuracion/suscripcion?pago=order-1', settlement: { result: 'activated' } })
  })

  it('también puede rechazar', async () => {
    const s = setup()
    await s.service.simulate('u1', 'order-1', 'rejected')
    expect(s.orders.settle.mock.calls[0][0].outcome).toBe('rejected')
  })

  it('una orden que no existe, o de otro proveedor, no se simula', async () => {
    expect(await setup({ stored: undefined }).service.simulate('u1', 'x', 'approved')).toEqual({ error: 'No encontramos esa orden de pago' })
    const s = setup({ stored: storedOrder({ provider: 'flow' }) })
    expect(await s.service.simulate('u1', 'order-1', 'approved')).toEqual({ error: 'No encontramos esa orden de pago' })
    expect(s.orders.settle).not.toHaveBeenCalled()
  })

  it('quien no pertenece a la empresa de la orden no puede simularla', async () => {
    const s = setup({ role: null })
    expect(await s.service.simulate('intruso', 'order-1', 'approved')).toEqual({ error: 'No tienes permisos para administrar la suscripción' })
    expect(s.orders.settle).not.toHaveBeenCalled()
  })

  it('un administrador tampoco: solo el propietario paga', async () => {
    const s = setup({ role: 'admin' })
    expect(await s.service.simulate('u1', 'order-1', 'approved')).toEqual({ error: 'Solo el propietario de la empresa puede contratar o renovar módulos' })
    expect(s.orders.settle).not.toHaveBeenCalled()
  })

  it('autoriza contra la empresa DE LA ORDEN, no contra una que mande el cliente', async () => {
    const s = setup({ stored: storedOrder({ organizationId: 'org-ajena' }) })
    await s.service.simulate('u1', 'order-1', 'approved')
    expect(s.authorize).toHaveBeenCalledWith('u1', 'org-ajena', 'config.suscripcion.read')
  })
})

describe('PaymentService.orderStatus', () => {
  it('devuelve cómo va la orden de esta empresa', async () => {
    const s = setup({ stored: storedOrder({ status: 'paid', paidAt: NOW, months: 3, items: [{ module: 'pos', name: 'POS', unitPrice: 1, amount: 3 }] }) })
    expect(await s.service.orderStatus('u1', ORG, 'order-1')).toEqual({
      id: 'order-1', status: 'paid', totalAmount: price('pos'), currency: 'CLP', months: 3, modules: ['POS'], paidAt: NOW,
    })
  })

  it('exige permiso de ver la suscripción', async () => {
    const s = setup({ role: null })
    expect(await s.service.orderStatus('u1', ORG, 'order-1')).toBeNull()
    expect(s.orders.findById).not.toHaveBeenCalled()
  })

  it('una orden de otra empresa no se ve, aunque se conozca su id', async () => {
    expect(await setup({ stored: storedOrder({ organizationId: 'org-ajena' }) }).service.orderStatus('u1', ORG, 'order-1')).toBeNull()
  })

  it('una orden inexistente da null', async () => {
    expect(await setup({ stored: undefined }).service.orderStatus('u1', ORG, 'x')).toBeNull()
  })
})

describe('PaymentService.simulatedOrder', () => {
  it('solo el propietario, y solo con el proveedor simulado', async () => {
    expect(await setup().service.simulatedOrder('u1', 'order-1')).toMatchObject({ id: 'order-1', status: 'pending' })
    expect(await setup({ role: 'admin' }).service.simulatedOrder('u1', 'order-1')).toBeNull()
    expect(await setup({ role: null }).service.simulatedOrder('u1', 'order-1')).toBeNull()
    expect(await setup({ provider: null }).service.simulatedOrder('u1', 'order-1')).toBeNull()
    expect(await setup({ stored: storedOrder({ provider: 'flow' }) }).service.simulatedOrder('u1', 'order-1')).toBeNull()
    expect(await setup({ stored: undefined }).service.simulatedOrder('u1', 'order-1')).toBeNull()
  })
})
