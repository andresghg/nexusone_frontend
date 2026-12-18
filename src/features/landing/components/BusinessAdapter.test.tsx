// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { BUSINESS_PROFILES } from '../data/businessProfiles'
import { BusinessAdapter } from './BusinessAdapter'

afterEach(cleanup)
const list = () => screen.getByRole('list')
const items = () => within(list()).getAllByRole('listitem').map((li) => li.textContent!)

describe('BusinessAdapter', () => {
  it('ofrece un negocio por perfil, como opciones de un mismo grupo con su pregunta', () => {
    render(<BusinessAdapter />)
    const group = screen.getByRole('group', { name: 'Elige cómo trabaja tu negocio' })
    const radios = within(group).getAllByRole('radio')
    expect(radios).toHaveLength(BUSINESS_PROFILES.length)
    expect(new Set(radios.map((r) => r.getAttribute('name'))).size).toBe(1)
  })

  it('al cargar muestra el primer negocio, con su módulo a medida resaltado como tal', () => {
    render(<BusinessAdapter />)
    expect((screen.getByRole('radio', { name: 'Clínica' }) as HTMLInputElement).checked).toBe(true)
    expect(items()).toEqual(['AgendaDisponible', 'ClientesDisponible', 'Historial de atencionesA medida', 'FacturaciónDisponible'])
    expect(screen.getByText(/La agenda y los clientes ya existen/)).toBeTruthy()
  })

  it('lo que existe dice "Disponible" y lo que no, "A medida": el significado va en el texto, no solo en el color', () => {
    render(<BusinessAdapter />)
    const text = items()
    expect(text.filter((t) => t.endsWith('A medida'))).toHaveLength(1)
    expect(text.filter((t) => t.endsWith('Disponible'))).toHaveLength(3)
  })

  it('al cambiar de negocio se rearma el menú y la explicación', async () => {
    const user = userEvent.setup()
    render(<BusinessAdapter />)
    await user.click(screen.getByRole('radio', { name: 'Taller' }))
    expect(items().map((t) => t.replace(/(Disponible|A medida)$/, ''))).toEqual(['Órdenes de trabajo', 'Clientes', 'Inventario', 'Facturación'])
    expect(items()[0]).toMatch(/A medida$/)
    expect(screen.getByText(/Un taller trabaja con órdenes de trabajo/)).toBeTruthy()
    expect(screen.queryByText('Agenda de pacientes')).toBeNull()
  })

  it('la Agenda ya existe: se muestra como disponible, nunca como "a medida"', async () => {
    const user = userEvent.setup()
    render(<BusinessAdapter />)
    for (const label of ['Clínica', 'Peluquería']) {
      await user.click(screen.getByRole('radio', { name: label }))
      expect(items().find((t) => t.startsWith('Agenda'))).toBe('AgendaDisponible')
    }
  })

  it('una tienda no necesita nada a medida: ningún módulo resaltado y se dice', async () => {
    const user = userEvent.setup()
    render(<BusinessAdapter />)
    await user.click(screen.getByRole('radio', { name: 'Tienda' }))
    expect(items().some((t) => t.endsWith('A medida'))).toBe(false)
    expect(screen.getByText(/No hace falta construir nada/)).toBeTruthy()
  })

  it('se maneja con el teclado: las flechas cambian de negocio', async () => {
    const user = userEvent.setup()
    render(<BusinessAdapter />)
    screen.getByRole('radio', { name: 'Clínica' }).focus()
    await user.keyboard('{ArrowDown}')
    expect((screen.getByRole('radio', { name: 'Peluquería' }) as HTMLInputElement).checked).toBe(true)
    expect(items()).toContain('Comisiones por profesionalA medida')
    expect(items()[0]).toBe('AgendaDisponible')
  })

  it('anuncia el cambio a quien usa lector de pantalla (región en vivo)', () => {
    const { container } = render(<BusinessAdapter />)
    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull()
  })

  it('la lista se nombra con el negocio elegido', async () => {
    const user = userEvent.setup()
    render(<BusinessAdapter />)
    expect(screen.getByRole('list', { name: 'Módulos para Clínica' })).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: 'Distribuidora' }))
    expect(screen.getByRole('list', { name: 'Módulos para Distribuidora' })).toBeTruthy()
  })

  it('siempre aclara que es un ejemplo y que lo "A medida" aún no existe', () => {
    render(<BusinessAdapter />)
    expect(screen.getByText(/Ejemplo ilustrativo/).textContent).toMatch(/todavía no existen/)
  })

  it('dos instancias en la misma página no comparten el grupo de opciones', () => {
    const { container } = render(
      <>
        <BusinessAdapter />
        <BusinessAdapter />
      </>,
    )
    const names = new Set([...container.querySelectorAll('input[type=radio]')].map((r) => r.getAttribute('name')))
    expect(names.size).toBe(2)
  })

  it('cada opción tiene una zona táctil de al menos 44 px de alto', () => {
    const { container } = render(<BusinessAdapter />)
    for (const chip of container.querySelectorAll('label > span')) expect(chip.className).toContain('min-h-11')
  })
})
