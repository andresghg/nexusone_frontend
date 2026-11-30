import { ORDER_TTL_HOURS } from '../constants'
import type { OrderStatus } from '../types/subscription'

/** Una orden nace pendiente y termina en un estado final; de un estado final no se vuelve (lo exige también la base). */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['paid', 'failed', 'expired', 'canceled'],
  paid: [],
  failed: [],
  expired: [],
  canceled: [],
}

export const canTransition = (from: OrderStatus, to: OrderStatus) => TRANSITIONS[from].includes(to)
export const isFinalStatus = (status: OrderStatus) => TRANSITIONS[status].length === 0

export const orderExpiresAt = (createdAt: Date) => new Date(createdAt.getTime() + ORDER_TTL_HOURS * 60 * 60 * 1000)
export const isOrderExpired = (expiresAt: Date, now: Date) => now >= expiresAt
