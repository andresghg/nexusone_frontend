import { describe, expect, it } from 'vitest'
import type { ModuleRecord } from '../types/subscription'
import { buildModuleAccessMap } from './moduleAccessMap'

const NOW = new Date('2026-11-27T15:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const days = (n: number) => new Date(NOW.getTime() + n * DAY)
const rec = (moduleKey: string, paidUntil: Date | null = null, enabled = true): ModuleRecord => ({ moduleKey, enabled, paidUntil })
const states = (records: ModuleRecord[]) => Object.fromEntries(Object.entries(buildModuleAccessMap(records, NOW)).map(([k, v]) => [k, v.state]))

describe('buildModuleAccessMap', () => {
  it('sin registros no hay módulos', () => {
    expect(buildModuleAccessMap([], NOW)).toEqual({})
  })

  it('calcula el estado de cada módulo por separado', () => {
    expect(states([rec('pos', days(10)), rec('gestion', days(-2)), rec('finanzas', days(-30)), rec('otro', days(10), false)])).toEqual({
      pos: 'active', gestion: 'grace', finanzas: 'read_only', otro: 'off',
    })
  })

  it('sin vencimiento es activo', () => {
    expect(states([rec('pos', null)])).toEqual({ pos: 'active' })
  })

  it('con filas repetidas gana el mejor estado, en cualquier orden', () => {
    const rows = [rec('pos', days(-90)), rec('pos', days(-2)), rec('pos', days(10)), rec('pos', days(10), false)]
    expect(states(rows)).toEqual({ pos: 'active' })
    expect(states([...rows].reverse())).toEqual({ pos: 'active' })
    expect(states([rec('pos', days(-90)), rec('pos', days(-2))])).toEqual({ pos: 'grace' })
    expect(states([rec('pos', days(10), false), rec('pos', days(-90))])).toEqual({ pos: 'read_only' })
  })

  it('con el mismo estado gana la que dura más; sin vencimiento gana a una con fecha', () => {
    const map = buildModuleAccessMap([rec('pos', days(5)), rec('pos', days(40)), rec('pos', days(10))], NOW)
    expect(map.pos.paidUntil).toEqual(days(40))
    const unlimited = buildModuleAccessMap([rec('pos', days(40)), rec('pos', null)], NOW)
    expect(unlimited.pos.paidUntil).toBeNull()
    const unlimitedFirst = buildModuleAccessMap([rec('pos', null), rec('pos', days(40))], NOW)
    expect(unlimitedFirst.pos.paidUntil).toBeNull()
  })

  it('una clave rara no contamina el resultado', () => {
    const map = buildModuleAccessMap([rec('__proto__', days(10)), rec('constructor', days(10))], NOW)
    expect(Object.keys(map).sort()).toEqual(['__proto__', 'constructor'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('respeta una gracia distinta', () => {
    expect(buildModuleAccessMap([rec('pos', days(-2))], NOW, 1).pos.state).toBe('read_only')
  })
})
