import { describe, expect, it } from 'vitest'
import { PAID_MODULE_KEYS } from '../types/subscription'
import { initialModuleRows } from './trial'

const NOW = new Date('2026-11-27T15:00:00Z')

describe('initialModuleRows', () => {
  it('sin prueba gratis una empresa nueva nace sin módulos', () => {
    expect(initialModuleRows(NOW, 0)).toEqual([])
  })

  it.each([-5, Number.NaN, Number.NEGATIVE_INFINITY])('una prueba de %s días no da nada', (trial) => {
    expect(initialModuleRows(NOW, trial)).toEqual([])
  })

  it('con prueba, deja todos los módulos hasta hoy + los días de prueba', () => {
    const rows = initialModuleRows(NOW, 14)
    expect(rows.map((r) => r.moduleKey)).toEqual([...PAID_MODULE_KEYS])
    for (const row of rows) expect(row.paidUntil).toEqual(new Date('2026-12-11T15:00:00Z'))
  })

  it('ignora fracciones de día y no modifica la fecha recibida', () => {
    const now = new Date(NOW)
    expect(initialModuleRows(now, 7.9)[0].paidUntil).toEqual(new Date('2026-12-04T15:00:00Z'))
    expect(now).toEqual(NOW)
  })
})
