import { MODULE_CATALOG, CATALOG_CURRENCY } from '../catalog'
import { MAX_MONTHS } from '../constants'
import { PAID_MODULE_KEYS, type ModuleCatalogEntry, type PaidModuleKey, type Quote } from '../types/subscription'

export type QuoteInput = { modules: readonly string[]; months?: number }
export type QuoteResult = { quote: Quote } | { error: string }

const isPaidModule = (value: string): value is PaidModuleKey => (PAID_MODULE_KEYS as readonly string[]).includes(value)

/**
 * Total a pagar por UNA empresa: suma de los módulos elegidos × meses.
 * Se calcula SIEMPRE en el servidor con el catálogo: el navegador solo dice qué módulos quiere, nunca cuánto cuestan.
 * Los módulos repetidos cuentan una vez, y las líneas salen en el orden del catálogo, no en el que llegaron.
 */
export function buildQuote(
  input: QuoteInput,
  catalog: Record<PaidModuleKey, ModuleCatalogEntry> = MODULE_CATALOG,
  currency: string = CATALOG_CURRENCY,
): QuoteResult {
  const months = input.months ?? 1
  if (!Number.isInteger(months) || months < 1 || months > MAX_MONTHS) {
    return { error: `El período debe ser de 1 a ${MAX_MONTHS} meses` }
  }

  const requested = new Set(input.modules)
  if (requested.size === 0) return { error: 'Elige al menos un módulo' }
  for (const key of requested) {
    if (!isPaidModule(key)) return { error: 'Uno de los módulos elegidos no está disponible' }
  }

  const lines = PAID_MODULE_KEYS.filter((key) => requested.has(key)).map((key) => {
    const entry = catalog[key]
    return { module: key, name: entry.name, unitPrice: entry.monthlyPrice, months, amount: entry.monthlyPrice * months }
  })

  return { quote: { currency, months, lines, total: lines.reduce((sum, line) => sum + line.amount, 0) } }
}
