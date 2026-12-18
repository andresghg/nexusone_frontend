// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installMatchMedia } from '@/hooks/hooks.test-util'
import { useTheme } from '@/hooks/use-theme'
import { THEME_INIT_SCRIPT, THEME_KEY } from './theme-script'

const DARK = '(prefers-color-scheme: dark)'
const root = () => document.documentElement
const runScript = () => new Function(THEME_INIT_SCRIPT)()

beforeEach(() => {
  window.localStorage.clear()
  root().classList.remove('dark')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('THEME_INIT_SCRIPT', () => {
  it.each([
    // [guardado, el sistema prefiere oscuro, ¿queda oscuro?]
    [null, true, true],
    [null, false, false],
    ['dark', false, true],
    ['light', true, false],
    ['dark', true, true],
    ['light', false, false],
    ['azul', true, true], // valor inválido: manda el sistema
    ['azul', false, false],
  ])('guardado %s, sistema oscuro %s → oscuro: %s', (stored, prefersDark, expected) => {
    installMatchMedia({ [DARK]: prefersDark })
    if (stored) window.localStorage.setItem(THEME_KEY, stored)
    runScript()
    expect(root().classList.contains('dark')).toBe(expected)
  })

  it('quita la clase si estaba puesta y el tema resulta claro', () => {
    installMatchMedia({ [DARK]: false })
    root().classList.add('dark')
    runScript()
    expect(root().classList.contains('dark')).toBe(false)
  })

  it('con el almacenamiento bloqueado no lanza ni cambia nada', () => {
    installMatchMedia({ [DARK]: true })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(() => runScript()).not.toThrow()
    expect(root().classList.contains('dark')).toBe(false)
  })

  it('usa la misma clave que useTheme', () => {
    expect(THEME_INIT_SCRIPT).toContain(`"${THEME_KEY}"`)
    installMatchMedia({ [DARK]: false })
    const { result } = renderHook(() => useTheme())
    act(() => result.current.toggleTheme()) // → oscuro, guardado con THEME_KEY
    root().classList.remove('dark')
    runScript()
    expect(window.localStorage.getItem(THEME_KEY)).toBe('dark')
    expect(root().classList.contains('dark')).toBe(true)
  })

  it('decide igual que useTheme en todas las combinaciones (no se desincronizan)', () => {
    for (const stored of [null, 'dark', 'light', 'azul']) {
      for (const prefersDark of [true, false]) {
        window.localStorage.clear()
        root().classList.remove('dark')
        installMatchMedia({ [DARK]: prefersDark })
        if (stored) window.localStorage.setItem(THEME_KEY, stored)
        runScript()
        const fromScript = root().classList.contains('dark')
        root().classList.remove('dark')
        const { result, unmount } = renderHook(() => useTheme())
        expect(result.current.theme === 'dark', `guardado=${stored} sistema=${prefersDark}`).toBe(fromScript)
        unmount()
      }
    }
  })
})
