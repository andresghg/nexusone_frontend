import 'server-only'
import { accessService, type IAccessResolver } from '@/features/organization/services/AccessService'
import { organizationRepository, type IOrganizationRepository } from '@/features/organization/services/OrganizationRepository'
import { FakePaymentProvider } from '../payments/FakePaymentProvider'
import { resolvePaymentProvider } from '../payments/providers'
import type { ModuleOrder, PaymentEvent, PaymentProvider, Settlement } from '../payments/types'
import { joinNames } from '../utils/subscriptionAlerts'
import { orderExpiresAt } from '../utils/orderStatus'
import { buildQuote } from '../utils/quote'
import { buildSubscriptionOverview } from '../utils/subscriptionOverview'
import type { OrderStatus } from '../types/subscription'
import { moduleOrderRepository, type IModuleOrderRepository } from './ModuleOrderRepository'

const NO_ACCESS = 'No tienes permisos para administrar la suscripción'
const OWNER_ONLY = 'Solo el propietario de la empresa puede contratar o renovar módulos'
const UNAVAILABLE = 'El pago en línea no está disponible por ahora'
const GENERIC = 'No se pudo iniciar el pago. Inténtalo de nuevo'

export type OrderStatusView = {
  id: string
  status: OrderStatus
  totalAmount: number
  currency: string
  months: number
  modules: string[] // nombres de los módulos de la orden
  paidAt: Date | null
}

export class PaymentService {
  constructor(
    private readonly orders: IModuleOrderRepository,
    private readonly organizations: Pick<IOrganizationRepository, 'findModules' | 'findByUserAndId'>,
    private readonly access: IAccessResolver,
    private readonly provider: PaymentProvider | null,
    private readonly siteUrl: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private returnPath(slug: string, orderId: string) {
    return `/dashboard/${slug}/configuracion/suscripcion?pago=${orderId}`
  }

  /**
   * Crea la orden de pago de los módulos elegidos y devuelve adónde enviar a pagar. Solo el propietario.
   * El total sale SIEMPRE del catálogo en el servidor; lo que mande el navegador solo es "qué módulos y cuántos meses".
   */
  async startCheckout(userId: string, organizationId: string, input: { modules: string[]; months: number }): Promise<{ checkoutUrl: string } | { error: string }> {
    if (!this.provider) return { error: UNAVAILABLE }

    const access = await this.access.authorize(userId, organizationId, 'config.suscripcion.read')
    if (!access) return { error: NO_ACCESS }
    if (access.role !== 'owner') return { error: OWNER_ONLY }

    const result = buildQuote(input)
    if ('error' in result) return { error: result.error }
    const { quote } = result

    // Lo que no vence no se paga: evita cobrar de más por un módulo que ya es permanente
    const overview = buildSubscriptionOverview(await this.organizations.findModules(access.organizationId), this.now())
    const permanent = overview.modules.filter((m) => m.unlimited && quote.lines.some((line) => line.module === m.key))
    if (permanent.length > 0) {
      const names = joinNames(permanent.map((m) => m.name))
      return { error: `${names} no ${permanent.length === 1 ? 'necesita' : 'necesitan'} pago: no ${permanent.length === 1 ? 'tiene' : 'tienen'} vencimiento` }
    }

    const organization = await this.organizations.findByUserAndId(userId, access.organizationId)
    if (!organization) return { error: NO_ACCESS }

    const createdAt = this.now()
    const order = await this.orders.create({
      organizationId: access.organizationId,
      currency: quote.currency,
      totalAmount: quote.total,
      months: quote.months,
      items: quote.lines.map((line) => ({ module: line.module, name: line.name, unitPrice: line.unitPrice, amount: line.amount })),
      provider: this.provider.name,
      createdBy: userId,
      expiresAt: orderExpiresAt(createdAt),
    })

    try {
      const checkout = await this.provider.createCheckout({
        orderId: order.id,
        amount: order.totalAmount,
        currency: order.currency,
        description: `NexusOne · ${joinNames(quote.lines.map((l) => l.name))} (${quote.months} ${quote.months === 1 ? 'mes' : 'meses'})`,
        returnUrl: `${this.siteUrl.replace(/\/+$/, '')}${this.returnPath(organization.slug, order.id)}`,
      })
      await this.orders.setProviderReference(order.id, checkout.reference)
      return { checkoutUrl: checkout.checkoutUrl }
    } catch (error) {
      console.error('[pagos] no se pudo crear el cobro en el proveedor', error)
      await this.orders.cancel(order.id).catch(() => undefined)
      return { error: GENERIC }
    }
  }

  /**
   * Aplica el aviso de un pago (ya verificado por el proveedor). Es idempotente: repetirlo no cambia nada.
   * Lo inconsistente (monto, proveedor, referencia, orden desconocida o ya cerrada) no activa nada y queda en el registro.
   */
  async confirm(event: PaymentEvent): Promise<Settlement> {
    const settlement = await this.orders.settle(event, this.now())
    if (settlement.result === 'mismatch' || settlement.result === 'needs_review' || settlement.result === 'not_found') {
      console.error('[pagos] aviso de pago que requiere revisión', { orderId: event.orderId, provider: event.provider, reference: event.reference, settlement })
    }
    return settlement
  }

  /** Solo con el proveedor simulado (desarrollo): la persona elige aprobar o rechazar el pago de una orden suya. */
  async simulate(userId: string, orderId: string, outcome: PaymentEvent['outcome']): Promise<{ returnPath: string; settlement: Settlement } | { error: string }> {
    if (!(this.provider instanceof FakePaymentProvider)) return { error: UNAVAILABLE }

    const order = await this.orders.findById(orderId)
    if (!order || order.provider !== this.provider.name) return { error: 'No encontramos esa orden de pago' }

    const access = await this.access.authorize(userId, order.organizationId, 'config.suscripcion.read')
    if (!access || access.role !== 'owner') return { error: access ? OWNER_ONLY : NO_ACCESS }
    const organization = await this.organizations.findByUserAndId(userId, order.organizationId)
    if (!organization) return { error: NO_ACCESS }

    const settlement = await this.confirm(this.provider.eventFor(order, outcome))
    return { returnPath: this.returnPath(organization.slug, order.id), settlement }
  }

  /** La orden de esta empresa, para mostrar cómo terminó el pago al volver. Null si no existe o es de otra empresa. */
  async orderStatus(userId: string, organizationId: string, orderId: string): Promise<OrderStatusView | null> {
    const access = await this.access.authorize(userId, organizationId, 'config.suscripcion.read')
    if (!access) return null
    const order = await this.orders.findById(orderId)
    if (!order || order.organizationId !== access.organizationId) return null
    return toStatusView(order)
  }

  /** Datos de una orden para la página del proveedor simulado (solo su propietario). */
  async simulatedOrder(userId: string, orderId: string): Promise<OrderStatusView | null> {
    if (!(this.provider instanceof FakePaymentProvider)) return null
    const order = await this.orders.findById(orderId)
    if (!order || order.provider !== this.provider.name) return null
    const access = await this.access.authorize(userId, order.organizationId, 'config.suscripcion.read')
    return access?.role === 'owner' ? toStatusView(order) : null
  }
}

const toStatusView = (order: ModuleOrder): OrderStatusView => ({
  id: order.id,
  status: order.status,
  totalAmount: order.totalAmount,
  currency: order.currency,
  months: order.months,
  modules: order.items.map((item) => item.name),
  paidAt: order.paidAt,
})

export const paymentService = new PaymentService(
  moduleOrderRepository,
  organizationRepository,
  accessService,
  resolvePaymentProvider(process.env),
  process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
)
