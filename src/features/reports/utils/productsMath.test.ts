import { describe, expect, it } from 'vitest'
import { averagePrice, changeBetween, changeText, sharePercent } from './productsMath'
import { previousRange } from './reportRange'

describe('sharePercent', () => {
  it('es la parte sobre el todo con un decimal', () => {
    expect(sharePercent(1, 3)).toBe(33.3)
    expect(sharePercent(50, 200)).toBe(25)
    expect(sharePercent(200, 200)).toBe(100)
  })
  it('sin todo no hay porcentaje', () => {
    expect(sharePercent(5, 0)).toBe(0)
  })
})

describe('averagePrice', () => {
  it('divide el importe por la cantidad y redondea a los decimales de la moneda', () => {
    expect(averagePrice(4760, 4, 0)).toBe(1190)
    expect(averagePrice(10, 3, 2)).toBe(3.33)
    expect(averagePrice(10, 3, 0)).toBe(3)
  })
  it('sin cantidad vendida es 0', () => {
    expect(averagePrice(100, 0, 2)).toBe(0)
    expect(averagePrice(100, -1, 2)).toBe(0)
  })
})

describe('changeBetween', () => {
  it('sube, baja o queda igual', () => {
    expect(changeBetween(150, 100)).toEqual({ kind: 'up', percent: 50 })
    expect(changeBetween(75, 100)).toEqual({ kind: 'down', percent: 25 })
    expect(changeBetween(100, 100)).toEqual({ kind: 'same' })
    expect(changeBetween(100.4, 100)).toEqual({ kind: 'same' }) // menos de 0,5 % se redondea a 0
  })
  it('si antes no se vendía es nuevo; si tampoco ahora, sin cambios', () => {
    expect(changeBetween(10, 0)).toEqual({ kind: 'new' })
    expect(changeBetween(0, 0)).toEqual({ kind: 'same' })
  })
  it('lo dice en palabras', () => {
    expect(changeText({ kind: 'up', percent: 12 })).toBe('12 % más que el período anterior')
    expect(changeText({ kind: 'down', percent: 8 })).toBe('8 % menos que el período anterior')
    expect(changeText({ kind: 'new' })).toBe('No se vendía en el período anterior')
    expect(changeText({ kind: 'same' })).toBe('Sin cambios frente al período anterior')
  })
})

describe('previousRange', () => {
  it('es el período inmediatamente anterior con los mismos días', () => {
    expect(previousRange({ from: '2026-11-01', to: '2026-11-30' })).toEqual({ from: '2026-10-02', to: '2026-10-31' })
    expect(previousRange({ from: '2026-11-23', to: '2026-11-23' })).toEqual({ from: '2026-11-22', to: '2026-11-22' })
    expect(previousRange({ from: '2026-03-01', to: '2026-03-07' })).toEqual({ from: '2026-02-22', to: '2026-02-28' })
  })
})
