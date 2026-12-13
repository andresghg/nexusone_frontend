import { describe, expect, it } from 'vitest'
import { ACTIVITY_REFRESH_MS, INACTIVITY_MS, decideActivity } from './activity'

const NOW = 1_800_000_000_000

describe('decideActivity', () => {
  it('sin marca previa se crea una', () => {
    expect(decideActivity(NaN, NOW)).toBe('refresh')
    expect(decideActivity(0, NOW)).toBe('refresh')
  })

  it('con actividad reciente no se reescribe la cookie', () => {
    expect(decideActivity(NOW - 5_000, NOW)).toBe('keep')
    expect(decideActivity(NOW - (ACTIVITY_REFRESH_MS - 1), NOW)).toBe('keep')
  })

  it('pasado el minuto se renueva la marca', () => {
    expect(decideActivity(NOW - ACTIVITY_REFRESH_MS, NOW)).toBe('refresh')
    expect(decideActivity(NOW - INACTIVITY_MS, NOW)).toBe('refresh')
  })

  it('más de 30 minutos sin actividad expira la sesión', () => {
    expect(decideActivity(NOW - INACTIVITY_MS - 1, NOW)).toBe('expired')
  })
})
