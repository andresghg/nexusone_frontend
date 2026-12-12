// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installMatchMedia } from '@/hooks/hooks.test-util'
import { ThemeSwitcher } from './ThemeSwitcher'

const DARK = '(prefers-color-scheme: dark)'
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.classList.remove('dark')
})
afterEach(cleanup)

describe('ThemeSwitcher', () => {
  it('sin elección previa queda en "Auto" y sigue al sistema', () => {
    installMatchMedia({ [DARK]: true })
    render(<ThemeSwitcher />)
    expect(radio('Auto').checked).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('elegir "Claro" u "Oscuro" manda sobre el sistema y se guarda', async () => {
    installMatchMedia({ [DARK]: true })
    render(<ThemeSwitcher />)
    await userEvent.click(radio('Claro'))
    expect(radio('Claro').checked).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(window.localStorage.getItem('nexus.theme')).toBe('light')
    await userEvent.click(radio('Oscuro'))
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(window.localStorage.getItem('nexus.theme')).toBe('dark')
  })

  it('volver a "Auto" otra vez sigue al sistema', async () => {
    installMatchMedia({ [DARK]: false })
    window.localStorage.setItem('nexus.theme', 'dark')
    render(<ThemeSwitcher />)
    expect(radio('Oscuro').checked).toBe(true)
    await userEvent.click(radio('Auto'))
    expect(radio('Auto').checked).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })
})
