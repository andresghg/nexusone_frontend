import { describe, expect, it } from 'vitest'
import { MODULE_CATALOG } from '../catalog'
import type { ModuleRecord } from '../types/subscription'
import { buildSubscriptionOverview } from './subscriptionOverview'

const NOW = new Date('2026-11-27T15:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const days = (n: number) => new Date(NOW.getTime() + n * DAY)
const rec = (moduleKey: string, paidUntil: Date | null = null, enabled = true): ModuleRecord => ({ moduleKey, enabled, paidUntil })
const get = (records: ModuleRecord[], key: string) => buildSubscriptionOverview(records, NOW).modules.find((m) => m.key === key)!

describe('buildSubscriptionOverview', () => {
  it('lista siempre todos los módulos del catálogo, en su orden, con nombre, descripción y precio', () => {
    const { modules, currency, currencyDecimals } = buildSubscriptionOverview([], NOW)
    expect(modules.map((m) => m.key)).toEqual(['pos', 'gestion', 'finanzas'])
    for (const m of modules) {
      expect(m).toMatchObject({ name: MODULE_CATALOG[m.key].name, description: MODULE_CATALOG[m.key].description, monthlyPrice: MODULE_CATALOG[m.key].monthlyPrice })
    }
    expect(currency).toBe('CLP')
    expect(currencyDecimals).toBe(0)
  })

  it('un módulo que nunca se contrató sale apagado y sin fechas', () => {
    expect(get([], 'pos')).toMatchObject({ state: 'off', unlimited: false, paidUntil: null, graceEndsAt: null, daysLeft: null })
  })

  it('pagado: activo, con la fecha en ISO, fin de gracia y días que quedan', () => {
    const m = get([rec('pos', days(20))], 'pos')
    expect(m).toMatchObject({ state: 'active', unlimited: false, daysLeft: 20 })
    expect(m.paidUntil).toBe(days(20).toISOString())
    expect(m.graceEndsAt).toBe(days(25).toISOString())
  })

  it('sin vencimiento: activo e ilimitado, sin fechas', () => {
    expect(get([rec('pos', null)], 'pos')).toMatchObject({ state: 'active', unlimited: true, paidUntil: null, graceEndsAt: null, daysLeft: null })
  })

  it('vencido: gracia con los días que quedan, y después solo lectura', () => {
    expect(get([rec('pos', days(-2))], 'pos')).toMatchObject({ state: 'grace', daysLeft: 3, unlimited: false })
    expect(get([rec('pos', days(-9))], 'pos')).toMatchObject({ state: 'read_only', daysLeft: null, unlimited: false })
  })

  it('apagado aunque tenga fecha futura', () => {
    expect(get([rec('pos', days(30), false)], 'pos')).toMatchObject({ state: 'off', unlimited: false })
  })

  it('ignora módulos guardados que no se venden', () => {
    const { modules } = buildSubscriptionOverview([rec('dashboard', null), rec('legacy', days(5))], NOW)
    expect(modules.map((m) => m.key)).toEqual(['pos', 'gestion', 'finanzas'])
  })

  it('con filas repetidas de un módulo gana la favorable', () => {
    expect(get([rec('pos', days(-30)), rec('pos', days(10))], 'pos').state).toBe('active')
  })

  it('el resultado es serializable: solo texto, números y nulos', () => {
    const copy = JSON.parse(JSON.stringify(buildSubscriptionOverview([rec('pos', days(3)), rec('gestion', null)], NOW)))
    expect(copy).toEqual(buildSubscriptionOverview([rec('pos', days(3)), rec('gestion', null)], NOW))
  })
})
