import type { ModuleCatalogEntry, PaidModuleKey } from './types/subscription'

export const CATALOG_CURRENCY = 'CLP'
export const CATALOG_CURRENCY_DECIMALS = 0 // el peso chileno no tiene centavos

/**
 * Lo que se vende: grupos completos de módulos, con pago mensual por empresa.
 * ⚠ PRECIOS PROVISIONALES: son valores de ejemplo para desarrollar. Hay que definirlos antes de cobrar.
 * Es la única fuente de precios: la pantalla de suscripción, el cálculo del total y la landing leen de aquí.
 */
export const MODULE_CATALOG: Record<PaidModuleKey, ModuleCatalogEntry> = {
  pos: {
    key: 'pos',
    name: 'POS',
    description: 'Facturación, clientes e inventario',
    monthlyPrice: 14990,
  },
  gestion: {
    key: 'gestion',
    name: 'Gestión',
    description: 'Calendario, tareas y mensajería',
    monthlyPrice: 9990,
  },
  finanzas: {
    key: 'finanzas',
    name: 'Finanzas',
    description: 'Reportes y movimientos bancarios',
    monthlyPrice: 9990,
  },
}
