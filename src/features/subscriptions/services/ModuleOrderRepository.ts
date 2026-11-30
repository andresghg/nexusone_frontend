import 'server-only'
import { and, desc, eq } from 'drizzle-orm'
import { db } from '@/db'
import { moduleOrders, organizationModules } from '@/db/schema'
import type { ModuleOrderItem } from '@/db/schema/payments'
import type { ModuleOrder, PaymentEvent, Settlement } from '../payments/types'
import type { OrderStatus } from '../types/subscription'
import { PAID_MODULE_KEYS } from '../types/subscription'
import { planActivation } from '../utils/activationPlan'
import { decideSettlement } from '../utils/decideSettlement'

export type NewOrder = {
  organizationId: string
  currency: string
  totalAmount: number
  months: number
  items: ModuleOrderItem[]
  provider: string
  createdBy: string
  expiresAt: Date
}

export interface IModuleOrderRepository {
  create(order: NewOrder): Promise<ModuleOrder>
  findById(orderId: string): Promise<ModuleOrder | undefined>
  /** Guarda la referencia del proveedor, una sola vez y solo en una orden pendiente. */
  setProviderReference(orderId: string, reference: string): Promise<void>
  /** Cierra como cancelada una orden pendiente (por ejemplo, si el proveedor no pudo crear el cobro). */
  cancel(orderId: string): Promise<void>
  /** Las últimas órdenes de una empresa, de la más nueva a la más antigua. */
  findRecent(organizationId: string, limit: number): Promise<ModuleOrder[]>
  /**
   * Aplica el aviso de un pago a su orden, TODO en una transacción con la orden bloqueada:
   * o se paga y se activan los módulos, o no cambia nada. Repetir el mismo aviso no suma tiempo dos veces.
   */
  settle(event: PaymentEvent, now: Date): Promise<Settlement>
}

type OrderRow = typeof moduleOrders.$inferSelect
const toOrder = (row: OrderRow): ModuleOrder => ({ ...row, status: row.status as OrderStatus })
const isPaidModule = (key: string) => (PAID_MODULE_KEYS as readonly string[]).includes(key)

class ModuleOrderRepository implements IModuleOrderRepository {
  async create(order: NewOrder) {
    const [row] = await db.insert(moduleOrders).values(order).returning()
    return toOrder(row)
  }

  async findById(orderId: string) {
    const [row] = await db.select().from(moduleOrders).where(eq(moduleOrders.id, orderId))
    return row ? toOrder(row) : undefined
  }

  async setProviderReference(orderId: string, reference: string) {
    await db.update(moduleOrders).set({ providerReference: reference }).where(and(eq(moduleOrders.id, orderId), eq(moduleOrders.status, 'pending')))
  }

  async cancel(orderId: string) {
    await db.update(moduleOrders).set({ status: 'canceled' }).where(and(eq(moduleOrders.id, orderId), eq(moduleOrders.status, 'pending')))
  }

  async findRecent(organizationId: string, limit: number) {
    const rows = await db.select().from(moduleOrders).where(eq(moduleOrders.organizationId, organizationId)).orderBy(desc(moduleOrders.createdAt)).limit(limit)
    return rows.map(toOrder)
  }

  async settle(event: PaymentEvent, now: Date): Promise<Settlement> {
    return db.transaction(async (tx) => {
      // FOR UPDATE: un segundo aviso del mismo pago espera a que este termine y ya encuentra la orden pagada
      const [row] = await tx.select().from(moduleOrders).where(eq(moduleOrders.id, event.orderId)).for('update')
      if (!row) return { result: 'not_found' }

      const order = toOrder(row)
      const decision = decideSettlement(order, event)

      switch (decision.action) {
        case 'mismatch':
          return { result: 'mismatch', reason: decision.reason }
        case 'review':
          return { result: 'needs_review', status: order.status }
        case 'noop':
          return { result: 'already_processed' }
        case 'fail':
          await tx.update(moduleOrders).set({ status: 'failed', providerReference: event.reference }).where(eq(moduleOrders.id, order.id))
          return { result: 'rejected' }
      }

      const activated: { module: string; paidUntil: Date | null }[] = []
      for (const item of order.items) {
        if (!isPaidModule(item.module)) continue
        const rows = await tx
          .select({ id: organizationModules.id, enabled: organizationModules.enabled, paidUntil: organizationModules.paidUntil })
          .from(organizationModules)
          .where(and(eq(organizationModules.organizationId, order.organizationId), eq(organizationModules.moduleKey, item.module)))
          .for('update')

        const plan = planActivation(rows, order.months, now)
        if (plan.kind === 'insert') {
          await tx.insert(organizationModules).values({ organizationId: order.organizationId, moduleKey: item.module, enabled: true, paidUntil: plan.paidUntil })
          activated.push({ module: item.module, paidUntil: plan.paidUntil })
        } else if (plan.kind === 'update') {
          await tx.update(organizationModules).set({ enabled: true, paidUntil: plan.paidUntil }).where(eq(organizationModules.id, plan.rowId))
          activated.push({ module: item.module, paidUntil: plan.paidUntil })
        } else {
          activated.push({ module: item.module, paidUntil: null })
        }
      }

      await tx.update(moduleOrders).set({ status: 'paid', paidAt: now, providerReference: event.reference }).where(eq(moduleOrders.id, order.id))
      return { result: 'activated', paidAt: now, activated }
    })
  }
}

export const moduleOrderRepository: IModuleOrderRepository = new ModuleOrderRepository()
