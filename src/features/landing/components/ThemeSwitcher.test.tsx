// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installMatchMedia } from '@/hooks/hooks.test-util'
import { ThemeSwitcher } from './ThemeSwitcher'

const DARK = '(prefers-color-scheme: dark)'

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.classList.remove('dark')
})
afterEach(cleanup)

describe('ThemeSwitcher', () => {
  it('sin elección previa sigue al sistema: sistema oscuro ofrece pasar a claro', () => {
    installMatchMedia({ [DARK]: true })
    render(<ThemeSwitcher />)
    expect(screen.getByRole('button', { name: 'Cambiar a modo claro' })).toBeTruthy()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('al hacer clic cambia el tema y guarda la elección', async () => {
    installMatchMedia({ [DARK]: false })
    render(<ThemeSwitcher />)
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar a modo oscuro' }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(window.localStorage.getItem('nexus.theme')).toBe('dark')
    expect(screen.getByRole('button', { name: 'Cambiar a modo claro' })).toBeTruthy()
  })
})
