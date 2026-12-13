// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { GuestOnly, PrimaryLink } from './SessionAware'

const clearCookies = () => {
  document.cookie.split(';').forEach((c) => {
    const name = c.split('=')[0]?.trim()
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  })
}
afterEach(() => {
  cleanup()
  clearCookies()
})

describe('SessionAware (landing estática)', () => {
  it('sin cookie de sesión ofrece crear la cuenta e iniciar sesión', () => {
    render(
      <>
        <PrimaryLink />
        <GuestOnly>
          <a href="/auth/login">Iniciar sesión</a>
        </GuestOnly>
      </>,
    )
    expect(screen.getByRole('link', { name: 'Crear mi cuenta' }).getAttribute('href')).toBe('/auth/registrar')
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeTruthy()
  })

  it('con la cookie de sesión de Supabase lleva al panel y oculta "Iniciar sesión"', () => {
    document.cookie = 'sb-abcdefg-auth-token=base64-xyz; path=/'
    render(
      <>
        <PrimaryLink />
        <GuestOnly>
          <a href="/auth/login">Iniciar sesión</a>
        </GuestOnly>
      </>,
    )
    expect(screen.getByRole('link', { name: 'Ir a mi panel' }).getAttribute('href')).toBe('/dashboard')
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).toBeNull()
  })

  it('la prop signedIn explícita manda sobre la cookie', () => {
    render(<PrimaryLink signedIn />)
    expect(screen.getByRole('link', { name: 'Ir a mi panel' })).toBeTruthy()
  })
})
