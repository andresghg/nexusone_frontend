// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { SubscriptionAlert } from '../types/subscription'
import { SubscriptionBanner } from './SubscriptionBanner'

afterEach(cleanup)

const alert = (over: Partial<SubscriptionAlert> = {}): SubscriptionAlert => ({
  id: 'grace', severity: 'warning', message: 'El pago de POS venció.', href: '/dashboard/a/configuracion/suscripcion', linkLabel: 'Renovar', ...over,
})

describe('SubscriptionBanner', () => {
  it('sin avisos no pinta nada', () => {
    const { container } = render(<SubscriptionBanner alerts={[]} />)
    expect(container.innerHTML).toBe('')
  })

  it('muestra el mensaje y un enlace a la suscripción', () => {
    render(<SubscriptionBanner alerts={[alert()]} />)
    expect(screen.getByText('El pago de POS venció.')).toBeTruthy()
    const link = screen.getByRole('link', { name: 'Renovar' })
    expect(link.getAttribute('href')).toBe('/dashboard/a/configuracion/suscripcion')
  })

  it('sin enlace (quien no puede ver la suscripción) muestra solo el mensaje', () => {
    render(<SubscriptionBanner alerts={[alert({ href: null, linkLabel: null })]} />)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('lo crítico se anuncia como alerta y lo demás como estado, para el lector de pantalla', () => {
    render(
      <SubscriptionBanner
        alerts={[
          alert({ id: 'read_only', severity: 'critical', message: 'POS está en solo lectura.' }),
          alert({ id: 'grace', severity: 'warning', message: 'Gestión venció.' }),
          alert({ id: 'expiring', severity: 'info', message: 'Finanzas vence pronto.' }),
        ]}
      />,
    )
    expect(screen.getAllByRole('alert').map((el) => el.textContent)).toEqual([expect.stringContaining('POS está en solo lectura.')])
    expect(screen.getAllByRole('status')).toHaveLength(2)
  })

  it('muestra todos los avisos, en el orden recibido', () => {
    render(<SubscriptionBanner alerts={[alert({ id: 'read_only', severity: 'critical', message: 'Primero.' }), alert({ message: 'Segundo.' })]} />)
    const texts = [...screen.getByTestId('subscription-banner').querySelectorAll('p')].map((p) => p.textContent)
    expect(texts).toEqual(['Primero.', 'Segundo.'])
  })

  it('cada gravedad lleva su propio ícono (el color no es lo único que distingue)', () => {
    const { container } = render(
      <SubscriptionBanner alerts={[alert({ id: 'read_only', severity: 'critical' }), alert({ severity: 'warning' }), alert({ id: 'expiring', severity: 'info' })]} />,
    )
    const icons = [...container.querySelectorAll('svg')].map((svg) => svg.getAttribute('class'))
    expect(new Set(icons.map((c) => c?.match(/lucide-[\w-]+/)?.[0])).size).toBe(3)
  })
})
