// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MODULE_CATALOG } from '../catalog'
import type { ModuleRecord } from '../types/subscription'
import { buildSubscriptionOverview } from '../utils/subscriptionOverview'
import { SubscriptionView } from './SubscriptionView'

const { startCheckoutAction } = vi.hoisted(() => ({ startCheckoutAction: vi.fn() }))
vi.mock('../action/payment-action', () => ({ startCheckoutAction }))

const assign = vi.fn()
beforeEach(() => {
  startCheckoutAction.mockReset().mockResolvedValue({ error: '', checkoutUrl: '/pago/simulado/order-1' })
  assign.mockReset()
  Object.defineProperty(window, 'location', { value: { ...window.location, assign }, writable: true })
})
afterEach(cleanup)

const NOW = new Date('2026-11-27T15:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const days = (n: number) => new Date(NOW.getTime() + n * DAY)
const rec = (moduleKey: string, paidUntil: Date | null): ModuleRecord => ({ moduleKey, enabled: true, paidUntil })
const price = (key: 'pos' | 'gestion' | 'finanzas') => MODULE_CATALOG[key].monthlyPrice
const clp = (n: number) => new RegExp(`\\$\\s?${n.toLocaleString('es-CL')}`)

const setup = (records: ModuleRecord[], canPay = true) => {
  const user = userEvent.setup()
  render(<SubscriptionView organizationId="org-1" overview={buildSubscriptionOverview(records, NOW)} canPay={canPay} locale="es-CL" timezone="America/Santiago" />)
  return user
}
const card = (name: string) => screen.getByText(name, { selector: 'label' }).closest('li')!
const total = () => screen.getByText('Total').nextElementSibling!.textContent!

describe('SubscriptionView · estado de los módulos', () => {
  it('lista los tres módulos con su descripción y precio mensual', () => {
    setup([])
    for (const entry of Object.values(MODULE_CATALOG)) {
      const li = card(entry.name)
      expect(li.textContent).toContain(entry.description)
      expect(li.textContent).toMatch(clp(entry.monthlyPrice))
      expect(li.textContent).toContain('al mes')
    }
  })

  it('pagado: Activo, con la fecha en el idioma de la empresa', () => {
    setup([rec('pos', days(30))])
    const li = card('POS')
    expect(within(li).getByText('Activo')).toBeTruthy()
    expect(li.textContent).toMatch(/Pagado hasta el 27 de diciembre de 2026/)
  })

  it('por vencer: agrega cuántos días quedan', () => {
    setup([rec('pos', days(3))])
    expect(card('POS').textContent).toMatch(/quedan 3 días/)
  })

  it('sin vencimiento: lo dice y no se puede marcar para pagar', () => {
    setup([rec('pos', null)])
    expect(card('POS').textContent).toContain('Sin vencimiento')
    expect((within(card('POS')).getByRole('checkbox') as HTMLInputElement).disabled).toBe(true)
  })

  it('en gracia: cuántos días quedan y hasta cuándo', () => {
    setup([rec('pos', days(-2))])
    const li = card('POS')
    expect(within(li).getByText('En gracia')).toBeTruthy()
    expect(li.textContent).toMatch(/Venció el 25 de noviembre de 2026\. Quedan 3 días de gracia, hasta el 30 de noviembre de 2026/)
  })

  it('en solo lectura: explica qué se puede y qué no', () => {
    setup([rec('pos', days(-30))])
    const li = card('POS')
    expect(within(li).getByText('Solo lectura')).toBeTruthy()
    expect(li.textContent).toMatch(/Puedes ver y exportar tus datos, pero no crear ni editar/)
  })

  it('sin contratar: No contratado', () => {
    setup([])
    expect(within(card('Finanzas')).getByText('No contratado')).toBeTruthy()
    expect(card('Finanzas').textContent).toContain('Aún no está activo en esta empresa')
  })

  it('la fecha respeta la zona horaria de la empresa (22:00 del 25 en Santiago ya es 26 en UTC)', () => {
    cleanup()
    render(<SubscriptionView organizationId="org-1" overview={buildSubscriptionOverview([rec('pos', new Date('2026-12-26T02:30:00Z'))], NOW)} canPay locale="es-CL" timezone="America/Santiago" />)
    expect(card('POS').textContent).toMatch(/Pagado hasta el 25 de diciembre de 2026/)
  })
})

describe('SubscriptionView · contratar o renovar (propietario)', () => {
  it('propone marcar lo que necesita atención y deja sin marcar lo ya pagado', () => {
    setup([rec('pos', days(30)), rec('gestion', days(-2))]) // pos pagado, gestión en gracia, finanzas sin contratar
    const checked = (name: string) => (within(card(name)).getByRole('checkbox') as HTMLInputElement).checked
    expect(checked('POS')).toBe(false)
    expect(checked('Gestión')).toBe(true)
    expect(checked('Finanzas')).toBe(true)
  })

  it('muestra el total de lo marcado, con una línea por módulo', () => {
    setup([])
    expect(total()).toMatch(clp(price('pos') + price('gestion') + price('finanzas')))
    const lines = screen.getByText('Total').closest('dl')!
    expect(within(lines as HTMLElement).getByText('POS')).toBeTruthy()
  })

  it('el total sigue lo que se marca y se desmarca', async () => {
    const user = setup([])
    await user.click(within(card('Gestión')).getByRole('checkbox'))
    await user.click(within(card('Finanzas')).getByRole('checkbox'))
    expect(total()).toMatch(clp(price('pos')))
    await user.click(within(card('Finanzas')).getByRole('checkbox'))
    expect(total()).toMatch(clp(price('pos') + price('finanzas')))
  })

  it('el período multiplica el total y lo aclara en cada línea', async () => {
    const user = setup([])
    await user.click(within(card('Gestión')).getByRole('checkbox'))
    await user.click(within(card('Finanzas')).getByRole('checkbox'))
    await user.selectOptions(screen.getByLabelText('Período'), '6')
    expect(total()).toMatch(clp(price('pos') * 6))
    expect(screen.getByText('POS · 6 meses')).toBeTruthy()
  })

  it('sin ningún módulo marcado no hay total, solo el motivo', async () => {
    const user = setup([])
    for (const name of ['POS', 'Gestión', 'Finanzas']) await user.click(within(card(name)).getByRole('checkbox'))
    expect(screen.queryByText('Total')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Elige al menos un módulo')
  })

  it('"Pagar" manda al servidor solo qué módulos y cuántos meses, y lleva a la página de pago', async () => {
    const user = setup([])
    await user.selectOptions(screen.getByLabelText('Período'), '3')
    await user.click(screen.getByRole('button', { name: 'Pagar' }))
    expect(startCheckoutAction).toHaveBeenCalledWith({ organizationId: 'org-1', modules: ['pos', 'gestion', 'finanzas'], months: 3 })
    expect(Object.keys(startCheckoutAction.mock.calls[0][0]).sort()).toEqual(['modules', 'months', 'organizationId']) // ningún precio
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/pago/simulado/order-1'))
  })

  it('paga solo lo que está marcado', async () => {
    const user = setup([])
    await user.click(within(card('Gestión')).getByRole('checkbox'))
    await user.click(within(card('Finanzas')).getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Pagar' }))
    expect(startCheckoutAction).toHaveBeenCalledWith(expect.objectContaining({ modules: ['pos'] }))
  })

  it('si el servidor rechaza, muestra el motivo y no cambia de página', async () => {
    startCheckoutAction.mockResolvedValue({ error: 'El pago en línea no está disponible por ahora', checkoutUrl: '' })
    const user = setup([])
    await user.click(screen.getByRole('button', { name: 'Pagar' }))
    expect((await screen.findByRole('alert')).textContent).toBe('El pago en línea no está disponible por ahora')
    expect(assign).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: 'Pagar' }) as HTMLButtonElement).disabled).toBe(false) // puede reintentar
  })

  it('el error anterior desaparece al reintentar', async () => {
    startCheckoutAction.mockResolvedValueOnce({ error: 'Falló', checkoutUrl: '' })
    const user = setup([])
    await user.click(screen.getByRole('button', { name: 'Pagar' }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Pagar' }))
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('mientras se crea la orden el botón se bloquea para no pagar dos veces', async () => {
    let resolve!: (value: { error: string; checkoutUrl: string }) => void
    startCheckoutAction.mockReturnValue(new Promise((r) => (resolve = r)))
    const user = setup([])
    await user.click(screen.getByRole('button', { name: 'Pagar' }))
    const busy = await screen.findByRole('button', { name: 'Redirigiendo…' })
    expect((busy as HTMLButtonElement).disabled).toBe(true)
    resolve({ error: '', checkoutUrl: '/pago/simulado/x' })
    await vi.waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
    expect(startCheckoutAction).toHaveBeenCalledTimes(1)
  })

  it('sin ningún módulo marcado no se puede pagar', async () => {
    const user = setup([])
    for (const name of ['POS', 'Gestión', 'Finanzas']) await user.click(within(card(name)).getByRole('checkbox'))
    expect((screen.getByRole('button', { name: 'Pagar' }) as HTMLButtonElement).disabled).toBe(true)
    expect(startCheckoutAction).not.toHaveBeenCalled()
  })

  it('avisa que se irá a la página de pago y volverá', () => {
    setup([])
    expect(screen.getByText('Te llevaremos a la página de pago y volverás aquí al terminar.')).toBeTruthy()
  })

  it('cada casilla está asociada a su módulo (se puede marcar por el nombre)', async () => {
    const user = setup([])
    await user.click(screen.getByLabelText('POS'))
    expect(total()).toMatch(clp(price('gestion') + price('finanzas')))
  })
})

describe('SubscriptionView · quien no es propietario', () => {
  it('ve los módulos y precios pero no puede elegir ni pagar', () => {
    setup([rec('pos', days(30))], false)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Pagar' })).toBeNull()
    expect(screen.queryByText('Total')).toBeNull()
    expect(screen.getByText('Solo el propietario de la empresa puede contratar o renovar módulos.')).toBeTruthy()
    expect(card('POS').textContent).toMatch(clp(price('pos')))
  })
})
