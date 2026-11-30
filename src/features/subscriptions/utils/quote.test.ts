import { describe, expect, it } from 'vitest'
import { MODULE_CATALOG } from '../catalog'
import type { ModuleCatalogEntry, PaidModuleKey } from '../types/subscription'
import { buildQuote } from './quote'

// Catálogo propio de la prueba: los precios reales son provisionales y no deben romper estos tests
const catalog: Record<PaidModuleKey, ModuleCatalogEntry> = {
  pos: { key: 'pos', name: 'POS', description: 'd', monthlyPrice: 10_000 },
  gestion: { key: 'gestion', name: 'Gestión', description: 'd', monthlyPrice: 5_000 },
  finanzas: { key: 'finanzas', name: 'Finanzas', description: 'd', monthlyPrice: 2_500 },
}
const ok = (modules: string[], months?: number) => {
  const result = buildQuote({ modules, months }, catalog, 'CLP')
  if (!('quote' in result)) throw new Error(result.error)
  return result.quote
}
const fail = (modules: string[], months?: number) => {
  const result = buildQuote({ modules, months }, catalog, 'CLP')
  if (!('error' in result)) throw new Error('debía fallar')
  return result.error
}

describe('buildQuote', () => {
  it('un módulo, un mes: su precio', () => {
    expect(ok(['pos'])).toEqual({
      currency: 'CLP', months: 1, total: 10_000,
      lines: [{ module: 'pos', name: 'POS', unitPrice: 10_000, months: 1, amount: 10_000 }],
    })
  })

  it('suma los módulos elegidos', () => {
    expect(ok(['pos', 'finanzas']).total).toBe(12_500)
    expect(ok(['pos', 'gestion', 'finanzas']).total).toBe(17_500)
  })

  it('multiplica por los meses, línea por línea', () => {
    const quote = ok(['pos', 'gestion'], 3)
    expect(quote.months).toBe(3)
    expect(quote.lines.map((l) => l.amount)).toEqual([30_000, 15_000])
    expect(quote.total).toBe(45_000)
  })

  it('el total es siempre la suma de las líneas', () => {
    for (const months of [1, 2, 6, 12]) {
      const quote = ok(['pos', 'gestion', 'finanzas'], months)
      expect(quote.total).toBe(quote.lines.reduce((s, l) => s + l.amount, 0))
    }
  })

  it('un módulo repetido se cobra una sola vez', () => {
    const quote = ok(['pos', 'pos', 'pos'])
    expect(quote.lines).toHaveLength(1)
    expect(quote.total).toBe(10_000)
  })

  it('las líneas salen en el orden del catálogo, no en el que llegaron', () => {
    expect(ok(['finanzas', 'pos', 'gestion']).lines.map((l) => l.module)).toEqual(['pos', 'gestion', 'finanzas'])
  })

  it('sin módulos no hay total', () => {
    expect(fail([])).toBe('Elige al menos un módulo')
  })

  it('un módulo que no se vende se rechaza, aunque venga con uno válido', () => {
    expect(fail(['pos', 'hacker'])).toBe('Uno de los módulos elegidos no está disponible')
    expect(fail(['dashboard'])).toBe('Uno de los módulos elegidos no está disponible') // siempre activo: no se compra
    expect(fail(['__proto__'])).toBe('Uno de los módulos elegidos no está disponible')
  })

  it.each([0, -1, 13, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rechaza %s meses', (months) => {
    expect(fail(['pos'], months)).toBe('El período debe ser de 1 a 12 meses')
  })

  it('acepta los extremos: 1 y 12 meses', () => {
    expect(ok(['pos'], 1).total).toBe(10_000)
    expect(ok(['pos'], 12).total).toBe(120_000)
  })

  it('sin indicar meses cobra uno', () => {
    expect(ok(['pos']).months).toBe(1)
  })

  it('con el catálogo real devuelve un total positivo y entero', () => {
    const result = buildQuote({ modules: ['pos', 'gestion', 'finanzas'] })
    if (!('quote' in result)) throw new Error(result.error)
    expect(Number.isInteger(result.quote.total)).toBe(true)
    expect(result.quote.total).toBe(Object.values(MODULE_CATALOG).reduce((s, e) => s + e.monthlyPrice, 0))
    expect(result.quote.currency).toBe('CLP')
  })
})
