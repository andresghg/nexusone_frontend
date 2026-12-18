// @vitest-environment jsdom
// Mover citas arrastrándolas: aquí se prueba lo que hace AgendaView con un movimiento (guardar, avisar, confirmar). El gesto
// de arrastrar en sí lo pone dnd-kit y se verificó en un navegador real; este archivo sustituye la grilla por un botón que
// "suelta" la primera cita en el lugar que cada prueba indica.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { updateAppointmentAction } from '../action/agenda-action'
import type { AppointmentView } from '../types/agenda'
import { DEFAULT_HOURS } from '../utils/workingHours'
import { AgendaView } from './AgendaView'
import { ana, appointment, NOW_ISO, ORG } from './fixtures.test-util'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh, replace: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/' }))
vi.mock('../action/agenda-action', () => ({
  setAppointmentStatusAction: vi.fn(), removeAppointmentAction: vi.fn(), createAppointmentAction: vi.fn(), updateAppointmentAction: vi.fn(),
  createResourceAction: vi.fn(), updateResourceAction: vi.fn(), setResourceActiveAction: vi.fn(), saveAgendaHoursAction: vi.fn(),
  listRemindersAction: vi.fn(), markReminderSentAction: vi.fn(), unmarkReminderSentAction: vi.fn(), saveReminderTemplateAction: vi.fn(),
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/billing/components/CustomerPicker', () => ({ CustomerPicker: () => <div data-testid="customer-picker" /> }))
// La grilla se sustituye: muestra lo que AgendaView le pasa y deja "soltar" la primera cita en otro lugar
vi.mock('./TimeGrid', () => ({
  TimeGrid: ({ appointments, onMove }: { appointments: AppointmentView[]; onMove: (a: AppointmentView, date: string, time: string) => void }) => (
    <div>
      {appointments.map((a) => (
        <p key={a.id} data-testid={`cita-${a.id}`}>{`${a.date} ${a.startTime}-${a.endTime}`}</p>
      ))}
      <button onClick={() => onMove(appointments[0], '2026-11-30', '14:30')}>soltar en el lunes 14:30</button>
    </div>
  ),
}))

const update = vi.mocked(updateAppointmentAction)
const cita = appointment({ id: '11111111-aaaa-4aaa-8aaa-111111111111', title: 'Control', customerId: null, contactName: 'Juan', contactPhone: '+56 9 1234 5678', resourceId: ana.id, resourceName: 'Ana', resourceColor: 'teal', notes: 'Traer examen' }) // 10:00–10:45 del 2026-11-28

const setup = (appointments = [cita]) => {
  const view = render(
    <AgendaView
      organizationId={ORG} basePath="/x" params={{ mode: 'dia', date: '2026-11-28', resource: undefined }} today="2026-11-28" nowTime="12:10" nowIso={NOW_ISO}
      timezone="America/Santiago" locale="es-CL" appointments={appointments} conflictIds={[]} resources={[ana]} hours={DEFAULT_HOURS} canEdit canPickCustomers
    />,
  )
  return view
}
const drop = () => userEvent.setup().click(screen.getByRole('button', { name: 'soltar en el lunes 14:30' }))

beforeEach(() => {
  refresh.mockClear()
  update.mockReset().mockResolvedValue({ error: '', success: 'Cita actualizada', conflicts: [] })
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})
afterEach(cleanup)

describe('AgendaView · mover una cita arrastrándola', () => {
  it('guarda la cita completa con el día y la hora nuevos, sin tocar nada más', async () => {
    setup()
    await drop()
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(update).toHaveBeenCalledWith({
      organizationId: ORG, appointmentId: cita.id, title: 'Control', date: '2026-11-30', time: '14:30', durationMinutes: 45,
      customerId: null, contactName: 'Juan', contactPhone: '+56 9 1234 5678', resourceId: ana.id, notes: 'Traer examen', allowOverlap: false,
    })
  })

  it('si se guardó, avisa y pide a la página los datos nuevos', async () => {
    setup()
    await drop()
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Cita movida'))
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('mientras el servidor responde la cita ya se ve en su lugar nuevo, con la misma duración', async () => {
    let finish: (value: Awaited<ReturnType<typeof updateAppointmentAction>>) => void = () => {}
    update.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    setup()
    expect(screen.getByTestId(`cita-${cita.id}`).textContent).toBe('2026-11-28 10:00-10:45')
    await drop()
    expect(screen.getByTestId(`cita-${cita.id}`).textContent).toBe('2026-11-30 14:30-15:15')
    finish({ error: '', success: 'Cita actualizada', conflicts: [] })
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('cuando la página trae la lista nueva, manda lo que dice el servidor y no lo provisional', async () => {
    let finish: (value: Awaited<ReturnType<typeof updateAppointmentAction>>) => void = () => {}
    update.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { rerender } = setup()
    await drop()
    expect(screen.getByTestId(`cita-${cita.id}`).textContent).toContain('2026-11-30 14:30')
    const saved = { ...cita, date: '2026-11-30', startTime: '14:30', endTime: '15:15' }
    rerender(
      <AgendaView organizationId={ORG} basePath="/x" params={{ mode: 'dia', date: '2026-11-28', resource: undefined }} today="2026-11-28" nowTime="12:10" nowIso={NOW_ISO}
        timezone="America/Santiago" locale="es-CL" appointments={[{ ...saved, startTime: '14:45', endTime: '15:30' }]} conflictIds={[]} resources={[ana]} hours={DEFAULT_HOURS} canEdit canPickCustomers />,
    )
    expect(screen.getByTestId(`cita-${cita.id}`).textContent).toBe('2026-11-30 14:45-15:30')
    finish({ error: '', success: 'Cita actualizada', conflicts: [] })
  })

  it('si el servidor la rechaza, vuelve a su lugar y muestra el motivo', async () => {
    update.mockResolvedValue({ error: 'No tienes permisos para modificar la agenda', success: '', conflicts: [] })
    setup()
    await drop()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No tienes permisos para modificar la agenda'))
    expect(screen.getByTestId(`cita-${cita.id}`).textContent).toBe('2026-11-28 10:00-10:45')
    expect(refresh).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('si falla la conexión, vuelve a su lugar y avisa en vez de dejarla a medias', async () => {
    update.mockRejectedValue(new Error('network'))
    setup()
    await drop()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No se pudo mover la cita. Inténtalo de nuevo'))
    expect(screen.getByTestId(`cita-${cita.id}`).textContent).toBe('2026-11-28 10:00-10:45')
  })
})

describe('AgendaView · mover sobre otra cita', () => {
  const conflicts = [{ id: 'x', title: 'Limpieza dental', startTime: '14:00', endTime: '15:00', resourceName: 'Luis' }]
  beforeEach(() => update.mockResolvedValue({ error: '', success: '', conflicts }))

  it('avisa con quién se cruza y NO la deja movida mientras no se confirme', async () => {
    setup()
    await drop()
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog.textContent).toContain('Esa hora se cruza con otra cita')
    expect(dialog.textContent).toContain('“Control”')
    expect(dialog.textContent).toContain('14:30')
    expect(within(dialog).getByText(/14:00–15:00 · Limpieza dental \(Luis\)/)).toBeTruthy()
    expect(screen.getByTestId(`cita-${cita.id}`).textContent).toBe('2026-11-28 10:00-10:45')
    expect(update).toHaveBeenCalledTimes(1)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('"Dejarla donde estaba" no guarda nada más', async () => {
    setup()
    await drop()
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Dejarla donde estaba' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(update).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId(`cita-${cita.id}`).textContent).toBe('2026-11-28 10:00-10:45')
  })

  it('"Moverla igualmente" la guarda autorizando el cruce', async () => {
    setup()
    await drop()
    update.mockResolvedValue({ error: '', success: 'Cita actualizada', conflicts: [] })
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Moverla igualmente' }))
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2))
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ appointmentId: cita.id, date: '2026-11-30', time: '14:30', allowOverlap: true }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Cita movida'))
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})
