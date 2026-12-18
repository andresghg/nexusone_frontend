// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { MobileMenu } from './MobileMenu'

afterEach(cleanup)
const primary = { href: '/auth/registrar', label: 'Crear mi cuenta' }
const open = () => userEvent.click(screen.getByRole('button', { name: 'Abrir menú' }))

describe('MobileMenu', () => {
  it('cerrado, solo muestra el botón de la hamburguesa', () => {
    render(<MobileMenu signedIn={false} primary={primary} />)
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('al abrir ofrece las secciones, iniciar sesión y crear cuenta', async () => {
    render(<MobileMenu signedIn={false} primary={primary} />)
    await open()
    const dialog = screen.getByRole('dialog', { name: 'Menú' })
    const nav = within(dialog).getByRole('navigation', { name: 'Menú' })
    expect(within(nav).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Qué incluye', '#hoy'],
      ['Cómo empezar', '#como-funciona'],
      ['A medida', '#a-medida'],
      ['Preguntas', '#preguntas'],
    ])
    expect(within(dialog).getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe('/auth/login')
    expect(within(dialog).getByRole('link', { name: 'Crear mi cuenta' }).getAttribute('href')).toBe('/auth/registrar')
  })

  it('elegir una sección cierra el menú para ver la página', async () => {
    render(<MobileMenu signedIn={false} primary={primary} />)
    await open()
    await userEvent.click(screen.getByRole('link', { name: 'Preguntas' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('con sesión ofrece ir al panel y no iniciar sesión', async () => {
    render(<MobileMenu signedIn primary={{ href: '/dashboard', label: 'Ir a mi panel' }} />)
    await open()
    expect(screen.getByRole('link', { name: 'Ir a mi panel' }).getAttribute('href')).toBe('/dashboard')
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).toBeNull()
  })
})
