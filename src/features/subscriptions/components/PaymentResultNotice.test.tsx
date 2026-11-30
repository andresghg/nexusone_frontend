// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { OrderStatus } from '../types/subscription'
import { PaymentResultNotice } from './PaymentResultNotice'

afterEach(cleanup)
const show = (status: OrderStatus, modules = ['POS']) => render(<PaymentResultNotice order={{ status, modules }} />)

describe('PaymentResultNotice', () => {
  it('pagado: confirma qué módulos quedaron activos (singular y plural)', () => {
    show('paid')
    expect(screen.getByRole('status').textContent).toBe('Pago aprobado. POS ya está activo en tu empresa.')
    cleanup()
    show('paid', ['POS', 'Gestión'])
    expect(screen.getByRole('status').textContent).toBe('Pago aprobado. POS y Gestión ya están activos en tu empresa.')
  })

  it('fallido: es una alerta y dice que se puede reintentar', () => {
    show('failed')
    expect(screen.getByRole('alert').textContent).toBe('El pago no se completó. Puedes intentarlo de nuevo cuando quieras.')
  })

  it('pendiente: pide esperar y actualizar, sin afirmar que se pagó', () => {
    show('pending')
    const text = screen.getByRole('status').textContent!
    expect(text).toMatch(/esperando la confirmación/)
    expect(text).not.toMatch(/aprobado/)
  })

  it.each(['canceled', 'expired'] as const)('una orden %s ya no está vigente', (status) => {
    show(status)
    expect(screen.getByRole('status').textContent).toMatch(/ya no está vigente/)
  })

  it('un pago no aprobado nunca dice "activo"', () => {
    for (const status of ['failed', 'pending', 'canceled', 'expired'] as const) {
      show(status)
      expect(document.body.textContent).not.toMatch(/ya está activo|ya están activos/)
      cleanup()
    }
  })
})
