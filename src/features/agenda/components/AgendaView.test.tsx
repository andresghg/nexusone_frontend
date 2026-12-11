// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listRemindersAction, removeAppointmentAction, setAppointmentStatusAction } from '../action/agenda-action'
import { AgendaView } from './AgendaView'
import { ana, appointment, archived, future, luis, NOW_ISO, ORG } from './fixtures.test-util'
import { DEFAULT_HOURS } from '../utils/workingHours'

const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh, replace: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/' }))
vi.mock('../action/agenda-action', () => ({
  setAppointmentStatusAction: vi.fn(), removeAppointmentAction: vi.fn(),
  createAppointmentAction: vi.fn(), updateAppointmentAction: vi.fn(), createResourceAction: vi.fn(), updateResourceAction: vi.fn(), setResourceActiveAction: vi.fn(), saveAgendaHoursAction: vi.fn(),
  listRemindersAction: vi.fn(), markReminderSentAction: vi.fn(), unmarkReminderSentAction: vi.fn(), saveReminderTemplateAction: vi.fn(),
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/billing/components/CustomerPicker', () => ({ CustomerPicker: () => <div data-testid="customer-picker" /> }))

const setStatus = vi.mocked(setAppointmentStatusAction)
const remove = vi.mocked(removeAppointmentAction)
const BASE = '/dashboard/acme/gestion/agenda'

type Props = Partial<Parameters<typeof AgendaView>[0]>
const setup = (props: Props = {}) =>
  render(
    <AgendaView
      organizationId={ORG} basePath={BASE} params={{ mode: 'dia', date: '2026-11-28', resource: undefined }} today="2026-11-28" nowTime="12:10" nowIso={NOW_ISO}
      timezone="America/Santiago" locale="es-CL" appointments={[appointment({ id: '1', title: 'Control' })]} conflictIds={[]} resources={[ana, luis]} hours={DEFAULT_HOURS} canEdit canPickCustomers {...props}
    />,
  )
const href = (name: string | RegExp) => screen.getByRole('link', { name }).getAttribute('href')

beforeEach(() => {
  push.mockClear()
  refresh.mockClear()
  setStatus.mockReset().mockResolvedValue({ error: '', success: 'Cita actualizada' })
  remove.mockReset().mockResolvedValue({ error: '', success: 'Cita eliminada' })
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})
afterEach(cleanup)

describe('AgendaView · encabezado y navegación', () => {
  it('muestra la fecha completa en la vista del día y el rango en la de la semana', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Agenda' })).toBeTruthy()
    expect(screen.getByText(/sábado.*28 de noviembre de 2026/i)).toBeTruthy()
    cleanup()
    setup({ params: { mode: 'semana', date: '2026-11-28', resource: undefined } })
    expect(screen.getByText(/23.*29 de noviembre de 2026/)).toBeTruthy()
  })

  it('día anterior, hoy y día siguiente son enlaces con la fecha correcta', () => {
    setup({ params: { mode: 'dia', date: '2026-12-01', resource: undefined } })
    expect(href('Día anterior')).toBe(`${BASE}?fecha=2026-11-30`)
    expect(href('Día siguiente')).toBe(`${BASE}?fecha=2026-12-02`)
    expect(href('Hoy')).toBe(BASE) // hoy es el valor por omisión: dirección limpia
  })

  it('en la vista de la semana se avanza de a siete días', () => {
    setup({ params: { mode: 'semana', date: '2026-11-28', resource: undefined } })
    expect(href('Semana anterior')).toBe(`${BASE}?vista=semana&fecha=2026-11-21`)
    expect(href('Semana siguiente')).toBe(`${BASE}?vista=semana&fecha=2026-12-05`)
  })

  it('el cambio de vista conserva la fecha y se indica cuál está activa', () => {
    setup({ params: { mode: 'dia', date: '2026-12-01', resource: undefined } })
    expect(href('Semana')).toBe(`${BASE}?vista=semana&fecha=2026-12-01`)
    expect(screen.getByRole('link', { name: 'Día' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Semana' }).getAttribute('aria-current')).toBeNull()
  })

  it('al navegar se conserva el filtro de profesional', () => {
    setup({ params: { mode: 'dia', date: '2026-11-28', resource: ana.id } })
    expect(href('Día siguiente')).toBe(`${BASE}?fecha=2026-11-29&profesional=${ana.id}`)
    expect(href('Semana')).toBe(`${BASE}?vista=semana&profesional=${ana.id}`)
  })

  it('en la semana, el encabezado de un día lleva a su vista del día', () => {
    setup({ params: { mode: 'semana', date: '2026-11-28', resource: undefined }, appointments: [] })
    const day = screen.getByRole('link', { name: /mar.*24/i })
    expect(day.getAttribute('href')).toBe(`${BASE}?fecha=2026-11-24`)
  })
})

describe('AgendaView · filtro por profesional', () => {
  it('sin profesionales creados no hay filtro', () => {
    setup({ resources: [] })
    expect(screen.queryByLabelText('Profesional')).toBeNull()
  })

  it('ofrece todos, sin profesional y los activos', () => {
    setup({ resources: [ana, luis, archived] })
    const options = within(screen.getByLabelText('Profesional')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Todos', 'Sin profesional', 'Ana', 'Luis'])
  })

  it('un profesional archivado aparece solo si es el que se está filtrando', () => {
    setup({ resources: [ana, archived], params: { mode: 'dia', date: '2026-11-28', resource: archived.id } })
    expect(within(screen.getByLabelText('Profesional')).getAllByRole('option').map((o) => o.textContent)).toContain('Pedro')
    expect((screen.getByLabelText('Profesional') as HTMLSelectElement).value).toBe(archived.id)
  })

  it('refleja el filtro actual', () => {
    setup({ params: { mode: 'dia', date: '2026-11-28', resource: 'none' } })
    expect((screen.getByLabelText('Profesional') as HTMLSelectElement).value).toBe('sin')
  })

  it('al elegir uno navega a la dirección con ese filtro', async () => {
    const user = userEvent.setup()
    setup()
    await user.selectOptions(screen.getByLabelText('Profesional'), ana.id)
    expect(push).toHaveBeenLastCalledWith(`${BASE}?profesional=${ana.id}`)
    await user.selectOptions(screen.getByLabelText('Profesional'), 'sin')
    expect(push).toHaveBeenLastCalledWith(`${BASE}?profesional=sin`)
    await user.selectOptions(screen.getByLabelText('Profesional'), '')
    expect(push).toHaveBeenLastCalledWith(BASE)
  })
})

describe('AgendaView · contenido', () => {
  it('muestra las citas del día; en la vista de la semana, las secciones de los días', () => {
    setup()
    expect(screen.getByRole('list', { name: 'Citas del día' })).toBeTruthy()
    cleanup()
    setup({ params: { mode: 'semana', date: '2026-11-28', resource: undefined } })
    expect(screen.getAllByRole('region')).toHaveLength(7)
  })

  it('un día sin citas lo dice', () => {
    setup({ appointments: [] })
    expect(screen.getByText('No hay citas este día')).toBeTruthy()
  })

  it('si no se pudo cargar muestra el motivo y ninguna cita', () => {
    setup({ loadError: 'No tienes permisos para ver la agenda' })
    expect(screen.getByRole('alert').textContent).toBe('No tienes permisos para ver la agenda')
    expect(screen.queryByText('Control')).toBeNull()
  })

  it('marca las citas que se cruzan', () => {
    setup({ appointments: [appointment({ id: '1', title: 'A' }), appointment({ id: '2', title: 'B' })], conflictIds: ['1', '2'] })
    expect(screen.getAllByText('Se cruza con otra cita')).toHaveLength(2)
  })
})

describe('AgendaView · solo lectura', () => {
  it('sin permiso para modificar se ve todo pero no hay botones ni menús', () => {
    setup({ canEdit: false })
    expect(screen.getByText('Control')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Nueva cita' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Profesionales' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Horario' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Recordatorios' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Acciones de la cita/ })).toBeNull()
  })
})

describe('AgendaView · nueva y editar', () => {
  it('"Nueva cita" abre el formulario con el día que se mira y la próxima media hora', async () => {
    const user = userEvent.setup()
    setup({ params: { mode: 'dia', date: '2026-11-28', resource: undefined } })
    await user.click(screen.getByRole('button', { name: 'Nueva cita' }))
    expect(await screen.findByRole('heading', { name: 'Nueva cita' })).toBeTruthy()
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-11-28')
    expect((screen.getByLabelText('Hora') as HTMLInputElement).value).toBe('12:30')
  })

  it('mirando otro día propone las 09:00', async () => {
    const user = userEvent.setup()
    setup({ params: { mode: 'dia', date: '2026-12-03', resource: undefined } })
    await user.click(screen.getByRole('button', { name: 'Nueva cita' }))
    expect((await screen.findByLabelText('Hora') as HTMLInputElement).value).toBe('09:00')
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-12-03')
  })

  it('con un profesional filtrado, la cita nueva parte con ese profesional', async () => {
    const user = userEvent.setup()
    setup({ params: { mode: 'dia', date: '2026-11-28', resource: luis.id } })
    await user.click(screen.getByRole('button', { name: 'Nueva cita' }))
    expect(((await screen.findAllByLabelText('Profesional')).at(-1) as HTMLSelectElement).value).toBe(luis.id)
  })

  it('con el filtro "sin profesional" la cita nueva no lleva profesional', async () => {
    const user = userEvent.setup()
    setup({ params: { mode: 'dia', date: '2026-11-28', resource: 'none' } })
    await user.click(screen.getByRole('button', { name: 'Nueva cita' }))
    await screen.findByRole('heading', { name: 'Nueva cita' })
    const selects = screen.getAllByLabelText('Profesional') as HTMLSelectElement[]
    expect(selects.at(-1)!.value).toBe('')
  })

  it('"Editar" abre el formulario con los datos de esa cita', async () => {
    const user = userEvent.setup()
    setup({ appointments: [appointment({ id: '1', title: 'Revisión', contactName: 'Lucía' })] })
    await user.click(screen.getByRole('button', { name: 'Acciones de la cita Revisión' }))
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }))
    expect(await screen.findByRole('heading', { name: 'Editar cita' })).toBeTruthy()
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('Revisión')
    expect((screen.getByLabelText('O escribe el nombre') as HTMLInputElement).value).toBe('Lucía') // se puede elegir cliente: la etiqueta cambia
  })

  it('"Profesionales" abre su diálogo', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Profesionales' }))
    expect(await screen.findByRole('heading', { name: 'Profesionales' })).toBeTruthy()
  })

  it('muestra la leyenda de colores con el texto de cada uno', () => {
    setup()
    const legend = screen.getByRole('list', { name: 'Significado de los colores' })
    expect(within(legend).getAllByRole('listitem').map((i) => i.textContent)).toEqual(['Hoy', 'Atendida', 'No asistió', 'Cancelada', 'Cruce de horario'])
  })

  it('si no se pudieron cargar las citas, no muestra la leyenda', () => {
    setup({ loadError: 'No se pudo cargar la agenda' })
    expect(screen.queryByRole('list', { name: 'Significado de los colores' })).toBeNull()
  })

  it('"Recordatorios" abre el diálogo y pide la lista de mañana de esa empresa', async () => {
    const user = userEvent.setup()
    vi.mocked(listRemindersAction).mockResolvedValue({ error: '', reminders: { range: 'manana', from: '2026-11-29', to: '2026-11-29', items: [], template: 'T {fecha} {hora}', usesDefaultTemplate: true } })
    setup()
    await user.click(screen.getByRole('button', { name: 'Recordatorios' }))
    expect(await screen.findByRole('heading', { name: 'Recordatorios' })).toBeTruthy()
    await waitFor(() => expect(listRemindersAction).toHaveBeenCalledWith({ organizationId: ORG, range: 'manana' }))
    expect(await screen.findByText('No hay citas pendientes para recordar en estos días.')).toBeTruthy()
  })

  it('"Horario" abre el diálogo con los 7 días del horario recibido', async () => {
    const user = userEvent.setup()
    setup({ hours: DEFAULT_HOURS.map((d) => (d.weekday === 7 ? { ...d, closed: true } : d)) })
    await user.click(screen.getByRole('button', { name: 'Horario' }))
    expect(await screen.findByRole('heading', { name: 'Horario de atención' })).toBeTruthy()
    expect(within(screen.getByRole('list', { name: 'Horario por día' })).getAllByRole('listitem')).toHaveLength(7)
    expect((screen.getByRole('switch', { name: 'Domingo abierto' }) as HTMLButtonElement).getAttribute('aria-checked')).toBe('false')
  })

  it('el selector de clientes solo está si se puede ver Clientes', async () => {
    const user = userEvent.setup()
    setup({ canPickCustomers: false })
    await user.click(screen.getByRole('button', { name: 'Nueva cita' }))
    await screen.findByRole('heading', { name: 'Nueva cita' })
    expect(screen.queryByTestId('customer-picker')).toBeNull()
  })
})

describe('AgendaView · estados y borrado', () => {
  const openMenu = (user: ReturnType<typeof userEvent.setup>, title: string) => user.click(screen.getByRole('button', { name: `Acciones de la cita ${title}` }))

  it('cambiar el estado llama a la acción, avisa y refresca la pantalla', async () => {
    const user = userEvent.setup()
    setup()
    await openMenu(user, 'Control')
    await user.click(screen.getByRole('menuitem', { name: 'Marcar como atendida' }))
    expect(setStatus).toHaveBeenCalledWith({ organizationId: ORG, appointmentId: '1', status: 'completed' })
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith('Cita actualizada')
  })

  it('si el servidor lo rechaza, muestra el motivo y no refresca', async () => {
    setStatus.mockResolvedValue({ error: 'La cita aún no empieza', success: '' })
    const user = userEvent.setup()
    setup()
    await openMenu(user, 'Control')
    await user.click(screen.getByRole('menuitem', { name: 'Cancelar cita' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('La cita aún no empieza'))
    expect(refresh).not.toHaveBeenCalled()
  })

  it('una cita futura no ofrece "atendida" (la interfaz no propone lo que el servidor rechazaría)', async () => {
    const user = userEvent.setup()
    // Hoy, más tarde que la hora actual (12:10)
    setup({ appointments: [appointment({ id: 'a-f', title: 'Futura', startTime: '17:00', endTime: '17:45', startsAt: '2026-11-28T20:00:00.000Z', endsAt: '2026-11-28T20:45:00.000Z' })] })
    await openMenu(user, 'Futura')
    expect(screen.queryByRole('menuitem', { name: 'Marcar como atendida' })).toBeNull()
  })

  it('eliminar pide confirmación y "Conservar" no borra nada', async () => {
    const user = userEvent.setup()
    setup()
    await openMenu(user, 'Control')
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog.textContent).toContain('¿Eliminar esta cita?')
    expect(dialog.textContent).toContain('“Control”')
    await user.click(within(dialog).getByRole('button', { name: 'Conservar' }))
    expect(remove).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('confirmar elimina, avisa y refresca', async () => {
    const user = userEvent.setup()
    setup()
    await openMenu(user, 'Control')
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }))
    expect(remove).toHaveBeenCalledWith({ organizationId: ORG, appointmentId: '1' })
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
    expect(toast.success).toHaveBeenCalledWith('Cita eliminada')
  })

  it('si eliminar falla, se muestra el motivo y no se refresca', async () => {
    remove.mockResolvedValue({ error: 'La cita no existe', success: '' })
    const user = userEvent.setup()
    setup()
    await openMenu(user, 'Control')
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('La cita no existe'))
    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('AgendaView · vista del mes', () => {
  const month = (over: Props = {}) => setup({ params: { mode: 'mes', date: '2026-11-28', resource: undefined }, ...over })

  it('el encabezado dice el mes y el año', () => {
    month()
    expect(screen.getByText(/^noviembre de 2026$/i)).toBeTruthy()
  })

  it('la vista Mes está en el selector, queda activa y conserva la fecha y el profesional', () => {
    month({ params: { mode: 'mes', date: '2026-12-01', resource: ana.id } })
    expect(screen.getByRole('link', { name: 'Mes' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Día' }).getAttribute('aria-current')).toBeNull()
    expect(href('Día')).toBe(`${BASE}?fecha=2026-12-01&profesional=${ana.id}`)
    expect(href('Semana')).toBe(`${BASE}?vista=semana&fecha=2026-12-01&profesional=${ana.id}`)
  })

  it('desde otra vista, "Mes" lleva a la grilla de esa fecha', () => {
    setup({ params: { mode: 'dia', date: '2026-12-15', resource: undefined } })
    expect(href('Mes')).toBe(`${BASE}?vista=mes&fecha=2026-12-15`)
  })

  it('mes anterior y mes siguiente van al día 1 del mes vecino', () => {
    month()
    expect(href('Mes anterior')).toBe(`${BASE}?vista=mes&fecha=2026-10-01`)
    expect(href('Mes siguiente')).toBe(`${BASE}?vista=mes&fecha=2026-12-01`)
    expect(href('Hoy')).toBe(`${BASE}?vista=mes`)
  })

  it('muestra la grilla del mes en lugar de la lista del día o las secciones de la semana', () => {
    month()
    expect(screen.getByRole('list', { name: 'Calendario del mes' })).toBeTruthy()
    expect(screen.queryAllByRole('region').length).toBe(1) // solo la lista del día seleccionado (móvil)
  })

  it('un día de la grilla lleva a su vista del día', () => {
    month()
    const link = within(screen.getByRole('list', { name: 'Calendario del mes' })).getByRole('link', { name: /martes.*24 de noviembre/i })
    expect(link.getAttribute('href')).toBe(`${BASE}?fecha=2026-11-24`)
  })

  it('"Nueva cita" abre el formulario con la fecha del mes que se mira', async () => {
    const user = userEvent.setup()
    month({ params: { mode: 'mes', date: '2026-12-01', resource: undefined } })
    await user.click(screen.getByRole('button', { name: /Nueva cita/ }))
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-12-01')
  })

  it('en el móvil, agendar desde un día vacío usa ese día y no el de la URL', async () => {
    const user = userEvent.setup()
    month({ appointments: [] })
    await user.click(within(screen.getByRole('list', { name: /elige un día/ })).getByRole('button', { name: /martes.*24 de noviembre/i }))
    await user.click(screen.getByRole('button', { name: /Agendar una cita/ }))
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-11-24')
  })

  it('si no se pudo cargar muestra el motivo y no la grilla', () => {
    month({ loadError: 'No se pudo cargar la agenda' })
    expect(screen.getByRole('alert').textContent).toContain('No se pudo cargar la agenda')
    expect(screen.queryByRole('list', { name: 'Calendario del mes' })).toBeNull()
  })
})
