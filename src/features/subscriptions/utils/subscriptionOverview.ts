import { CATALOG_CURRENCY, CATALOG_CURRENCY_DECIMALS, MODULE_CATALOG } from '../catalog'
import { PAID_MODULE_KEYS, type ModuleRecord, type SubscriptionOverview } from '../types/subscription'
import { buildModuleAccessMap } from './moduleAccessMap'

/** Todos los módulos del catálogo con su estado en esta empresa (los que nunca se contrataron salen como "off"). */
export function buildSubscriptionOverview(records: readonly ModuleRecord[], now: Date): SubscriptionOverview {
  const access = buildModuleAccessMap(records, now)
  return {
    currency: CATALOG_CURRENCY,
    currencyDecimals: CATALOG_CURRENCY_DECIMALS,
    modules: PAID_MODULE_KEYS.map((key) => {
      const entry = MODULE_CATALOG[key]
      const state = access[key] ?? { state: 'off' as const, paidUntil: null, graceEndsAt: null, daysLeft: null }
      return {
        key,
        name: entry.name,
        description: entry.description,
        monthlyPrice: entry.monthlyPrice,
        state: state.state,
        unlimited: state.state === 'active' && state.paidUntil === null,
        paidUntil: state.paidUntil?.toISOString() ?? null,
        graceEndsAt: state.graceEndsAt?.toISOString() ?? null,
        daysLeft: state.daysLeft,
      }
    }),
  }
}
