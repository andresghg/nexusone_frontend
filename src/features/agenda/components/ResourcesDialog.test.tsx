// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createResourceAction, setResourceActiveAction, updateResourceAction } from '../action/agenda-action'
import { ResourcesDialog } from './ResourcesDialog'
import { ana, archived, luis, ORG } from './fixtures.test-util'

vi.mock('../action/agenda-action', () => ({ createResourceAction: vi.fn(), updateResourceAction: vi.fn(), setResourceActiveAction: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const create = vi.mocked(createResourceAction)
const update = vi.mocked(updateResourceAction)
const setActive = vi.mocked(setResourceActiveAction)

const setup = (resources = [ana, luis, archived]) => {
  const onChanged = vi.fn()
  render(<ResourcesDialog open onOpenChange={vi.fn()} organizationId={ORG} resources={resources} onChanged={onChanged} />)
  return { onChanged }
}
const row = (name: string) => screen.getByText(name).closest('li')!

beforeEach(() => {
  create.mockReset().mockResolvedValue({ error: '', success: 'Profesional agregado', resource: ana })
  update.mockReset().mockResolvedValue({ error: '', success: 'Profesional actualizado', resource: ana })
  setActive.mockReset().mockResolvedValue({ error: '', success: 'Profesional archivado', resource: { ...ana, active: false } })
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})
afterEach(cleanup)

describe('ResourcesDialog · lista', () => {
  it('lista los profesionales con su nombre; los archivados llevan etiqueta y no se editan', () => {
    setup()
    const items = within(screen.getByRole('list', { name: 'Profesionales' })).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([expect.stringContaining('Ana'), expect.stringContaining('Luis'), expect.stringContaining('Pedro')])
    expect(within(row('Pedro')).getByText('Archivado')).toBeTruthy()
    expect(within(row('Pedro')).queryByRole('button', { name: /Editar/ })).toBeNull()
    expect(within(row('Pedro')).getByRole('button', { name: 'Reactivar a Pedro' })).toBeTruthy()
    expect(within(row('Ana')).getByRole('button', { name: 'Archivar a Ana' })).toBeTruthy()
  })

  it('sin profesionales explica que todas las citas van en una sola agenda', () => {
    setup([])
    expect(screen.getByText(/todas las citas van en una sola agenda/)).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Profesionales' })).toBeNull()
  })
})

describe('ResourcesDialog · agregar', () => {
  it('el botón está apagado mientras no hay nombre', () => {
    setup([])
    expect((screen.getByRole('button', { name: 'Agregar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('agrega con el nombre y el color elegido (turquesa por omisión), limpia el campo y avisa', async () => {
    const user = userEvent.setup()
    const { onChanged } = setup([])
    await user.type(screen.getByLabelText('Nuevo profesional'), 'Carla')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(create).toHaveBeenCalledWith({ organizationId: ORG, name: 'Carla', color: 'teal' })
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith('Profesional agregado')
    expect((screen.getByLabelText('Nuevo profesional') as HTMLInputElement).value).toBe('')
  })

  it('se puede elegir otro color por su nombre', async () => {
    const user = userEvent.setup()
    setup([])
    await user.type(screen.getByLabelText('Nuevo profesional'), 'Carla')
    await user.click(screen.getByRole('radio', { name: 'Rojo' }))
    await user.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(create).toHaveBeenCalledWith({ organizationId: ORG, name: 'Carla', color: 'red' })
  })

  it('un error (por ejemplo, nombre repetido) se muestra y no limpia lo escrito', async () => {
    create.mockResolvedValue({ error: 'Ya existe un profesional activo con ese nombre', success: '', resource: null })
    const user = userEvent.setup()
    const { onChanged } = setup([ana])
    await user.type(screen.getByLabelText('Nuevo profesional'), 'ana')
    await user.click(screen.getByRole('button', { name: 'Agregar' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Ya existe un profesional activo con ese nombre')
    expect((screen.getByLabelText('Nuevo profesional') as HTMLInputElement).value).toBe('ana')
    expect(onChanged).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('con Enter también agrega', async () => {
    const user = userEvent.setup()
    setup([])
    await user.type(screen.getByLabelText('Nuevo profesional'), 'Carla{Enter}')
    expect(create).toHaveBeenCalledTimes(1)
  })
})

describe('ResourcesDialog · editar y archivar', () => {
  it('editar cambia nombre y color con los valores actuales de partida', async () => {
    const user = userEvent.setup()
    const { onChanged } = setup([ana])
    await user.click(screen.getByRole('button', { name: 'Editar a Ana' }))
    const input = screen.getByLabelText('Nombre') as HTMLInputElement
    expect(input.value).toBe('Ana')
    const editing = screen.getByLabelText('Nombre').closest('li')!
    expect((within(editing).getByRole('radio', { name: 'Turquesa' }) as HTMLInputElement).checked).toBe(true)

    await user.clear(input)
    await user.type(input, 'Ana María')
    await user.click(within(editing).getByRole('radio', { name: 'Violeta' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(update).toHaveBeenCalledWith({ organizationId: ORG, resourceId: ana.id, name: 'Ana María', color: 'violet' })
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(toast.success).toHaveBeenCalledWith('Profesional actualizado')
  })

  it('un error al editar se muestra junto al formulario y no lo cierra', async () => {
    update.mockResolvedValue({ error: 'Ya existe un profesional activo con ese nombre', success: '', resource: null })
    const user = userEvent.setup()
    setup([ana])
    await user.click(screen.getByRole('button', { name: 'Editar a Ana' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Ya existe')
    expect(screen.getByLabelText('Nombre')).toBeTruthy()
  })

  it('cancelar la edición descarta lo escrito', async () => {
    const user = userEvent.setup()
    setup([ana])
    await user.click(screen.getByRole('button', { name: 'Editar a Ana' }))
    await user.type(screen.getByLabelText('Nombre'), ' cambiado')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(update).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Editar a Ana' }))
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('Ana')
  })

  it('archiva y reactiva con su acción y avisa', async () => {
    const user = userEvent.setup()
    const { onChanged } = setup([ana, archived])
    await user.click(screen.getByRole('button', { name: 'Archivar a Ana' }))
    expect(setActive).toHaveBeenCalledWith({ organizationId: ORG, resourceId: ana.id, active: false })
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith('Profesional archivado')

    await user.click(screen.getByRole('button', { name: 'Reactivar a Pedro' }))
    expect(setActive).toHaveBeenLastCalledWith({ organizationId: ORG, resourceId: archived.id, active: true })
  })

  it('si archivar falla, avisa con el motivo y no refresca', async () => {
    setActive.mockResolvedValue({ error: 'No se puede reactivar: ya hay un profesional activo con ese nombre', success: '', resource: null })
    const user = userEvent.setup()
    const { onChanged } = setup([archived])
    await user.click(screen.getByRole('button', { name: 'Reactivar a Pedro' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No se puede reactivar: ya hay un profesional activo con ese nombre'))
    expect(onChanged).not.toHaveBeenCalled()
  })
})
