// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppointmentCard } from './AppointmentCard'
import { appointment, future, NOW_ISO } from './fixtures.test-util'

afterEach(cleanup)
const NOW = new Date(NOW_ISO)

const setup = (props: Partial<Parameters<typeof AppointmentCard>[0]> = {}) => {
  const handlers = { onEdit: vi.fn(), onStatus: vi.fn(), onDelete: vi.fn() }
  const view = render(<AppointmentCard appointment={appointment()} conflict={false} canEdit now={NOW} {...handlers} {...props} />)
  return { ...handlers, ...view }
}
const openMenu = async (user: ReturnType<typeof userEvent.setup>, title = 'Control de rutina') => user.click(screen.getByRole('button', { name: `Acciones de la cita ${title}` }))
const menuItems = () => screen.getAllByRole('menuitem').map((item) => item.textContent?.trim())

describe('AppointmentCard · contenido', () => {
  it('muestra hora de inicio y fin, título, duración y se anuncia con su hora', () => {
    setup()
    expect(screen.getByRole('article', { name: '10:00, Control de rutina' })).toBeTruthy()
    expect(screen.getByText('10:00')).toBeTruthy()
    expect(screen.getByText('10:45')).toBeTruthy()
    expect(screen.getByText('45 min')).toBeTruthy()
  })

  it('prefiere el nombre del cliente registrado al nombre libre', () => {
    setup({ appointment: appointment({ customerName: 'María Pérez', contactName: 'Otro' }) })
    expect(screen.getByText('María Pérez')).toBeTruthy()
    expect(screen.queryByText('Otro')).toBeNull()
  })

  it('sin cliente muestra el nombre libre, y sin ninguno no muestra línea de nombre', () => {
    setup({ appointment: appointment({ contactName: 'Lucía' }) })
    expect(screen.getByText('Lucía')).toBeTruthy()
    cleanup()
    setup()
    expect(screen.queryByText('Lucía')).toBeNull()
  })

  it('muestra el profesional con su nombre (no solo su color) y las notas', () => {
    setup({ appointment: appointment({ resourceName: 'Ana', resourceColor: 'teal', notes: 'Trae exámenes' }) })
    expect(screen.getByText('Ana')).toBeTruthy()
    expect(screen.getByText('Trae exámenes')).toBeTruthy()
  })

  it.each([
    ['completed', 'Atendida'],
    ['canceled', 'Cancelada'],
    ['no_show', 'No asistió'],
  ] as const)('una cita %s lleva la etiqueta "%s"', (status, label) => {
    setup({ appointment: appointment({ status }) })
    expect(screen.getByText(label)).toBeTruthy()
  })

  it('una cita pendiente no lleva etiqueta de estado', () => {
    setup()
    for (const label of ['Atendida', 'Cancelada', 'No asistió', 'Pendiente']) expect(screen.queryByText(label)).toBeNull()
  })

  it('una cancelada se muestra tachada', () => {
    setup({ appointment: appointment({ status: 'canceled' }) })
    expect(screen.getByText('Control de rutina').className).toContain('line-through')
  })

  it('un cruce se dice con texto y se marca el borde', () => {
    const { container } = setup({ conflict: true })
    expect(screen.getByText('Se cruza con otra cita')).toBeTruthy()
    expect(container.querySelector('article')!.className).toContain('border-amber-500')
  })

  it('sin cruce no aparece el aviso', () => {
    setup()
    expect(screen.queryByText('Se cruza con otra cita')).toBeNull()
  })

  it('la versión compacta junta la hora (10:00–10:45) y oculta duración y notas', () => {
    setup({ compact: true, appointment: appointment({ notes: 'Nota larga' }) })
    expect(screen.getByText('10:00').parentElement!.textContent).toBe('10:00–10:45')
    expect(screen.queryByText('45 min')).toBeNull()
    expect(screen.queryByText('Nota larga')).toBeNull()
  })
})

describe('AppointmentCard · acciones', () => {
  it('sin permiso para modificar no hay menú', () => {
    setup({ canEdit: false })
    expect(screen.queryByRole('button', { name: /Acciones de la cita/ })).toBeNull()
  })

  it('una pendiente que ya empezó ofrece editar, atender, "no asistió", cancelar y eliminar', async () => {
    const user = userEvent.setup()
    setup()
    await openMenu(user)
    expect(menuItems()).toEqual(['Editar', 'Marcar como atendida', 'Marcar "no asistió"', 'Cancelar cita', 'Eliminar'])
  })

  it('una pendiente futura no se puede atender todavía', async () => {
    const user = userEvent.setup()
    setup({ appointment: future() })
    await openMenu(user)
    expect(menuItems()).toEqual(['Editar', 'Cancelar cita', 'Eliminar'])
  })

  it.each(['completed', 'canceled', 'no_show'] as const)('una cita %s solo se reabre o se elimina: no se edita', async (status) => {
    const user = userEvent.setup()
    setup({ appointment: appointment({ status }) })
    await openMenu(user)
    expect(menuItems()).toEqual(['Reabrir', 'Eliminar'])
  })

  it('cada opción llama a su acción con la cita', async () => {
    const user = userEvent.setup()
    const a = appointment()
    const { onEdit, onStatus, onDelete } = setup({ appointment: a })

    await openMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }))
    expect(onEdit).toHaveBeenCalledWith(a)

    await openMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Marcar como atendida' }))
    expect(onStatus).toHaveBeenCalledWith(a, 'completed')

    await openMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Cancelar cita' }))
    expect(onStatus).toHaveBeenCalledWith(a, 'canceled')

    await openMenu(user)
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
    expect(onDelete).toHaveBeenCalledWith(a)
  })

  it('el botón del menú nombra la cita para el lector de pantalla', () => {
    setup({ appointment: appointment({ title: 'Corte' }) })
    expect(within(screen.getByRole('article')).getByRole('button', { name: 'Acciones de la cita Corte' })).toBeTruthy()
  })
})

describe('AppointmentCard · colores con significado', () => {
  const frame = () => screen.getByRole('article')

  it.each([
    ['completed', 'Atendida', 'green'],
    ['no_show', 'No asistió', 'orange'],
    ['canceled', 'Cancelada', 'red'],
  ] as const)('"%s" lleva su etiqueta y su tarjeta en %s, con el estado dicho en texto', (status, label, color) => {
    setup({ appointment: appointment({ status }) })
    expect(screen.getByText(label).className).toContain(`bg-${color}-100`)
    expect(frame().className).toContain(`bg-${color}-50`)
  })

  it('una cita pendiente no tiene color de estado ni etiqueta', () => {
    setup()
    expect(screen.queryByText('Pendiente')).toBeNull()
    expect(frame().className).not.toMatch(/(green|red|orange)-/)
  })

  it('el cruce de horario va en ámbar', () => {
    setup({ conflict: true })
    expect(frame().className).toContain('border-amber-500')
    expect(screen.getByText('Se cruza con otra cita').className).toContain('text-amber-700')
  })
})
