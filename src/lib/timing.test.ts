import { afterEach, describe, expect, it, vi } from 'vitest'
import { timed } from './timing'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('timed', () => {
  it('devuelve el resultado sin escribir nada si PERF_LOG no está activo', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(await timed('x', async () => 42)).toBe(42)
    expect(log).not.toHaveBeenCalled()
  })

  it('con PERF_LOG=1 registra la etiqueta y el tiempo, también si la función falla', async () => {
    vi.stubEnv('PERF_LOG', '1')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(timed('falla', async () => { throw new Error('boom') })).rejects.toThrow('boom')
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^\[perf\] falla \d+\.\dms$/))
  })
})
