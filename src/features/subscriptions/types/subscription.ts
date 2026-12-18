export const PAID_MODULE_KEYS = ['pos', 'gestion', 'finanzas'] as const
export type PaidModuleKey = (typeof PAID_MODULE_KEYS)[number]

export type ModuleCatalogEntry = {
  key: PaidModuleKey
  name: string
  description: string
  /** Precio mensual por empresa, en unidades enteras de la moneda del catálogo. */
  monthlyPrice: number
}

export type QuoteLine = {
  module: PaidModuleKey
  name: string
  unitPrice: number
  months: number
  amount: number
}

export type Quote = {
  currency: string
  months: number
  lines: QuoteLine[]
  total: number
}

/**
 * Qué puede hacer una empresa con un módulo:
 * - active    → funciona completo (pagado, o sin vencimiento).
 * - grace     → venció hace poco: funciona completo, con un aviso.
 * - read_only → pasó la gracia: se puede ver y exportar, no crear ni anular.
 * - off       → nunca se activó o se desactivó: no se ve.
 */
export type ModuleAccessState = 'active' | 'grace' | 'read_only' | 'off'

export type ModuleAccess = {
  state: ModuleAccessState
  paidUntil: Date | null // null = sin vencimiento
  graceEndsAt: Date | null // solo si hay vencimiento
  /** Días que quedan: hasta vencer (active) o hasta que termine la gracia (grace). Si no aplica, null. */
  daysLeft: number | null
}

export const ORDER_STATUSES = ['pending', 'paid', 'failed', 'expired', 'canceled'] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

/** Un módulo de una empresa tal como está guardado: apagado o encendido, y hasta cuándo está pagado. */
export type ModuleRecord = { moduleKey: string; enabled: boolean; paidUntil: Date | null }

/** Un módulo del catálogo con su estado en esta empresa, listo para mostrar (fechas en ISO: viaja al navegador). */
export type ModuleOverview = {
  key: PaidModuleKey
  name: string
  description: string
  monthlyPrice: number
  state: ModuleAccessState
  unlimited: boolean // activo y sin vencimiento: no necesita pagar
  paidUntil: string | null
  graceEndsAt: string | null
  daysLeft: number | null
}

export type SubscriptionOverview = {
  currency: string
  currencyDecimals: number
  modules: ModuleOverview[]
}

export type AlertSeverity = 'critical' | 'warning' | 'info'

/** Aviso del banner sobre el estado de la suscripción de la empresa. */
export type SubscriptionAlert = {
  id: 'read_only' | 'grace' | 'expiring' | 'none'
  severity: AlertSeverity
  message: string
  href: string | null
  linkLabel: string | null
}
