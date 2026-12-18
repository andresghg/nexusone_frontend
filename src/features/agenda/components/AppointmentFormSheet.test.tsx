// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppointmentAction, updateAppointmentAction } from '../action/agenda-action'
import type { ConflictView } from '../types/agenda'
import { newAppointmentValues, valuesFromAppointment, type AppointmentFormValues } from '../utils/appointmentForm'
import { AppointmentFormSheet } from './AppointmentFormSheet'
import { ana, appointment, archived, luis, ORG } from './fixtures.test-util'

vi.mock('../action/agenda-action', () => ({ createAppointmentAction: vi.fn(), updateAppointmentAction: vi.fn() }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const CUSTOMER = '66666666-6666-4666-8666-666666666666'
vi.mock('@/features/billing/components/CustomerPicker', () => ({
  CustomerPicker: ({ value, onChange }: { value: { name: string } | null; onChange: (c: unknown) => void }) => (
    <div>
      <span data-testid="picked">{value?.name ?? 'ninguno'}</span>
      <button type="button" onClick={() => onChange({ id: '66666666-6666-4666-8666-666666666666', name: 'María Pérez', taxId: null, email: null, address: null })}>Elegir cliente</button>
      <button type="button" onClick={() => onChange(null)}>Quitar cliente</button>
    </div>
  ),
}))

const create = vi.mocked(createAppointmentAction)
const update = vi.mocked(updateAppointmentAction)
const ok = { error: '', success: 'Cita agendada', conflicts: [] as ConflictView[] }
const conflict: ConflictView = { id: 'x', title: 'Otra cita', startTime: '10:00', endTime: '11:00', resourceName: 'Ana' }

type Props = Partial<Parameters<typeof AppointmentFormSheet>[0]>
const base = (): AppointmentFormValues => newAppointmentValues('2026-11-28', '2026-11-28', '12:10', null)
const setup = (props: Props = {}) => {
  const onOpenChange = vi.fn()
  const onSaved = vi.fn()
  const view = render(
    <AppointmentFormSheet open onOpenChange={onOpenChange} organizationId={ORG} appointment={null} initialValues={base()} resources={[]} canPickCustomers={false} timezone="America/Santiago" onSaved={onSaved} {...props} />,
  )
  return { onOpenChange, onSaved, ...view }
}
const title = () => screen.getByLabelText('Título') as HTMLInputElement
const submit = (user: ReturnType<typeof userEvent.setup>, name = 'Agendar') => user.click(screen.getByRole('button', { name }))

beforeEach(() => {
  create.mockReset().mockResolvedValue(ok)
  update.mockReset().mockResolvedValue({ ...ok, success: 'Cita actualizada' })
  vi.mocked(toast.success).mockClear()
})
afterEach(cleanup)

describe('AppointmentFormSheet · nueva cita', () => {
  it('parte con el día que se mira y la próxima media hora', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Nueva cita' })).toBeTruthy()
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-11-28')
    expect((screen.getByLabelText('Hora') as HTMLInputElement).value).toBe('12:30')
    expect((screen.getByLabelText('Duración') as HTMLSelectElement).value).toBe('30')
    expect(title().value).toBe('')
  })

  it('aclara que las horas son de la zona horaria de la empresa', () => {
    setup()
    expect(screen.getByText(/zona horaria de tu empresa \(America\/Santiago\)/)).toBeTruthy()
  })

  it('agenda con lo escrito, avisa y se cierra', async () => {
    const user = userEvent.setup()
    const { onSaved, onOpenChange } = setup()
    await user.type(title(), 'Control anual')
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '15:30' } })
    await user.selectOptions(screen.getByLabelText('Duración'), '60')
    await user.type(screen.getByLabelText('Nombre de quien viene'), 'Ana')
    await user.type(screen.getByLabelText('Teléfono de contacto (opcional)'), '+56 9 1234 5678')
    await user.type(screen.getByLabelText('Notas'), 'Trae exámenes')
    await submit(user)

    expect(create).toHaveBeenCalledWith({
      organizationId: ORG, title: 'Control anual', date: '2026-12-01', time: '15:30', durationMinutes: 60,
      customerId: null, contactName: 'Ana', contactPhone: '+56 9 1234 5678', resourceId: null, notes: 'Trae exámenes', allowOverlap: false,
    })
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(toast.success).toHaveBeenCalledWith('Cita agendada')
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(update).not.toHaveBeenCalled()
  })

  it('sin título no llama al servidor y lo dice', async () => {
    const user = userEvent.setup()
    setup()
    await submit(user)
    expect((await screen.findByRole('alert')).textContent).toBe('Escribe un título')
    expect(create).not.toHaveBeenCalled()
  })

  it('un título de solo espacios tampoco', async () => {
    const user = userEvent.setup()
    setup()
    await user.type(title(), '   ')
    await submit(user)
    expect(create).not.toHaveBeenCalled()
  })

  it('un error del servidor se muestra y el formulario sigue abierto y editable', async () => {
    create.mockResolvedValue({ error: 'La duración mínima es de 5 minutos', success: '', conflicts: [] })
    const user = userEvent.setup()
    const { onOpenChange, onSaved } = setup()
    await user.type(title(), 'Control')
    await submit(user)
    expect((await screen.findByRole('alert')).textContent).toBe('La duración mínima es de 5 minutos')
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: 'Agendar' }) as HTMLButtonElement).disabled).toBe(false)
    expect(title().value).toBe('Control')
  })

  it('el error anterior desaparece al reintentar', async () => {
    create.mockResolvedValueOnce({ error: 'Falló', success: '', conflicts: [] })
    const user = userEvent.setup()
    setup()
    await user.type(title(), 'Control')
    await submit(user)
    await screen.findByRole('alert')
    await submit(user)
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('mientras guarda, el botón se bloquea para no agendar dos veces', async () => {
    let resolve!: (v: typeof ok) => void
    create.mockReturnValue(new Promise((r) => (resolve = r)))
    const user = userEvent.setup()
    setup()
    await user.type(title(), 'Control')
    await submit(user)
    await waitFor(() => expect((screen.getByRole('button', { name: /Agendar/ }) as HTMLButtonElement).disabled).toBe(true))
    resolve(ok)
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
  })

  it('el botón Cancelar cierra sin guardar', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = setup()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(create).not.toHaveBeenCalled()
  })
})

describe('AppointmentFormSheet · editar', () => {
  const existing = appointment({ id: 'a-9', title: 'Revisión', contactName: 'Lucía', notes: 'Nota', durationMinutes: 50, resourceId: luis.id, resourceName: 'Luis', resourceColor: 'blue' })

  it('carga los datos de la cita y guarda con su identificador', async () => {
    const user = userEvent.setup()
    const { onSaved } = setup({ appointment: existing, initialValues: valuesFromAppointment(existing), resources: [ana, luis] })
    expect(screen.getByRole('heading', { name: 'Editar cita' })).toBeTruthy()
    expect(title().value).toBe('Revisión')
    expect((screen.getByLabelText('Nombre de quien viene') as HTMLInputElement).value).toBe('Lucía')
    expect((screen.getByLabelText('Profesional') as HTMLSelectElement).value).toBe(luis.id)

    await user.clear(title())
    await user.type(title(), 'Revisión 2')
    await submit(user, 'Guardar cambios')
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ appointmentId: 'a-9', title: 'Revisión 2', resourceId: luis.id, contactName: 'Lucía', allowOverlap: false }))
    expect(create).not.toHaveBeenCalled()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(toast.success).toHaveBeenCalledWith('Cita actualizada')
  })

  it('una duración que no es de las habituales (50 min) se ofrece y queda elegida', () => {
    setup({ appointment: existing, initialValues: valuesFromAppointment(existing) })
    const select = screen.getByLabelText('Duración') as HTMLSelectElement
    expect(select.value).toBe('50')
    expect(within(select).getByRole('option', { name: '50 min' })).toBeTruthy()
  })

  it('al abrir otra cita, no arrastra lo escrito en la anterior', () => {
    const { rerender } = setup({ appointment: existing, initialValues: valuesFromAppointment(existing) })
    expect(title().value).toBe('Revisión')
    rerender(<AppointmentFormSheet open={false} onOpenChange={vi.fn()} organizationId={ORG} appointment={existing} initialValues={valuesFromAppointment(existing)} resources={[]} canPickCustomers={false} timezone="UTC" onSaved={vi.fn()} />)
    rerender(<AppointmentFormSheet open onOpenChange={vi.fn()} organizationId={ORG} appointment={null} initialValues={base()} resources={[]} canPickCustomers={false} timezone="UTC" onSaved={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Nueva cita' })).toBeTruthy()
    expect(title().value).toBe('')
  })

  it('al cerrar y volver a abrir una nueva, lo escrito antes se descarta', async () => {
    const user = userEvent.setup()
    const props = { onOpenChange: vi.fn(), organizationId: ORG, appointment: null, initialValues: base(), resources: [], canPickCustomers: false, timezone: 'UTC', onSaved: vi.fn() }
    const { rerender } = render(<AppointmentFormSheet open {...props} />)
    await user.type(title(), 'Borrador')
    rerender(<AppointmentFormSheet open={false} {...props} />)
    rerender(<AppointmentFormSheet open {...props} />)
    expect(title().value).toBe('')
  })
})

describe('AppointmentFormSheet · cruces de horario', () => {
  it('si hay cruce muestra con qué y no cierra ni avisa de éxito', async () => {
    create.mockResolvedValue({ error: '', success: '', conflicts: [conflict] })
    const user = userEvent.setup()
    const { onOpenChange, onSaved } = setup()
    await user.type(title(), 'Control')
    await submit(user)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Este horario se cruza con otra cita')
    expect(alert.textContent).toContain('10:00–11:00 · Otra cita (Ana)')
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('"Guardar igual" repite el envío permitiendo el cruce, y esta vez guarda', async () => {
    create.mockResolvedValueOnce({ error: '', success: '', conflicts: [conflict] }).mockResolvedValueOnce(ok)
    const user = userEvent.setup()
    const { onSaved, onOpenChange } = setup()
    await user.type(title(), 'Control')
    await submit(user)
    await user.click(await screen.findByRole('button', { name: 'Guardar igual' }))

    expect(create).toHaveBeenCalledTimes(2)
    expect(create.mock.calls[0][0].allowOverlap).toBe(false)
    expect(create.mock.calls[1][0].allowOverlap).toBe(true)
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('"Cambiar horario" quita el aviso y conserva lo escrito, sin guardar', async () => {
    create.mockResolvedValue({ error: '', success: '', conflicts: [conflict] })
    const user = userEvent.setup()
    setup()
    await user.type(title(), 'Control')
    await submit(user)
    await user.click(await screen.findByRole('button', { name: 'Cambiar horario' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(title().value).toBe('Control')
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('un cruce con un cuadro sin profesional no muestra paréntesis vacíos', async () => {
    create.mockResolvedValue({ error: '', success: '', conflicts: [{ ...conflict, resourceName: null }] })
    const user = userEvent.setup()
    setup()
    await user.type(title(), 'Control')
    await submit(user)
    expect((await screen.findByRole('alert')).textContent).toContain('10:00–11:00 · Otra cita')
    expect(screen.getByRole('alert').textContent).not.toContain('()')
  })

  it('al editar, el cruce también se avisa y "guardar igual" actualiza', async () => {
    update.mockResolvedValueOnce({ error: '', success: '', conflicts: [conflict] }).mockResolvedValueOnce({ ...ok, success: 'Cita actualizada' })
    const user = userEvent.setup()
    const a = appointment({ id: 'a-9' })
    setup({ appointment: a, initialValues: valuesFromAppointment(a) })
    await submit(user, 'Guardar cambios')
    await user.click(await screen.findByRole('button', { name: 'Guardar igual' }))
    expect(update.mock.calls.map((c) => c[0].allowOverlap)).toEqual([false, true])
  })
})

describe('AppointmentFormSheet · profesional y cliente', () => {
  it('sin profesionales creados no se muestra el campo', () => {
    setup({ resources: [] })
    expect(screen.queryByLabelText('Profesional')).toBeNull()
  })

  it('con profesionales se elige uno o ninguno, y se envía su id', async () => {
    const user = userEvent.setup()
    setup({ resources: [ana, luis] })
    const select = screen.getByLabelText('Profesional') as HTMLSelectElement
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sin profesional', 'Ana', 'Luis'])
    await user.selectOptions(select, ana.id)
    await user.type(title(), 'Control')
    await submit(user)
    expect(create.mock.calls[0][0].resourceId).toBe(ana.id)
  })

  it('un profesional archivado no se ofrece, salvo el que ya tiene la cita que se edita', () => {
    const a = appointment({ id: 'a-9', resourceId: archived.id, resourceName: 'Pedro', resourceColor: 'red' })
    setup({ appointment: a, initialValues: valuesFromAppointment(a), resources: [ana, archived] })
    const options = within(screen.getByLabelText('Profesional')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Sin profesional', 'Ana', 'Pedro (archivado)'])
    cleanup()
    setup({ resources: [ana, archived] })
    expect(within(screen.getByLabelText('Profesional')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sin profesional', 'Ana'])
  })

  it('sin permiso para ver clientes solo se escribe el nombre', () => {
    setup({ canPickCustomers: false })
    expect(screen.queryByText('Elegir cliente')).toBeNull()
    expect(screen.getByLabelText('Nombre de quien viene')).toBeTruthy()
  })

  it('con permiso se puede elegir un cliente: se envía su id y el nombre libre se descarta', async () => {
    const user = userEvent.setup()
    setup({ canPickCustomers: true })
    await user.type(screen.getByLabelText('O escribe el nombre'), 'Un nombre escrito')
    await user.type(screen.getByLabelText('Teléfono de contacto (opcional)'), '+56 9 1234 5678')
    await user.click(screen.getByRole('button', { name: 'Elegir cliente' }))
    expect(screen.getByTestId('picked').textContent).toBe('María Pérez')
    expect(screen.queryByLabelText('O escribe el nombre')).toBeNull() // con cliente registrado el nombre libre sobra
    expect(screen.queryByLabelText('Teléfono de contacto (opcional)')).toBeNull() // y su teléfono también: se lee de la ficha del cliente
    await user.type(title(), 'Control')
    await submit(user)
    expect(create.mock.calls[0][0]).toMatchObject({ customerId: CUSTOMER, contactName: '', contactPhone: '' })
  })

  it('quitar el cliente devuelve el campo de nombre', async () => {
    const user = userEvent.setup()
    setup({ canPickCustomers: true })
    await user.click(screen.getByRole('button', { name: 'Elegir cliente' }))
    await user.click(screen.getByRole('button', { name: 'Quitar cliente' }))
    expect(screen.getByLabelText('O escribe el nombre')).toBeTruthy()
  })

  it('al editar una cita con cliente, ese cliente aparece elegido', () => {
    const a = appointment({ id: 'a-9', customerId: CUSTOMER, customerName: 'María Pérez' })
    setup({ appointment: a, initialValues: valuesFromAppointment(a), canPickCustomers: true })
    expect(screen.getByTestId('picked').textContent).toBe('María Pérez')
  })
})
